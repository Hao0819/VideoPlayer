import { CameraRoll } from '@react-native-camera-roll/camera-roll';

/**
 * One item in the gallery. The fields follow the Asset model from the plan,
 * so importing maps straight across with no intermediate shape.
 */
export type MediaItem = {
  /** The gallery uri; the identity of an item until it is imported */
  uri: string;
  /**
   * The database id, once the item has been imported.
   *
   * Undefined for anything still in the gallery, which has no row yet. The
   * screens that act on a stored item -- set as folder cover, move to another
   * folder -- need the row, not the file, so they need this.
   *
   * This type now says two things at once: a gallery item and a library item.
   * They have drifted far enough apart (width and height are always 0 here,
   * assetId is only ever set on one of them) that they should become separate
   * types; that is a change across every screen, so it is not made here.
   */
  assetId?: string;
  /**
   * The folders this item should go in, outermost first, when it came out of
   * an archive that had folders in it.
   *
   * Only ever set by the zip import. Undefined means the destination chosen
   * for the run, which is what everything from the gallery uses.
   */
  folderPath?: readonly string[];
  /**
   * Whether this file is one of ours, written for this import and wanted by
   * nothing else, so the import may move it rather than copy it.
   *
   * Only the zip import sets it. A gallery uri is the user's own file and is
   * never moved; an archive's entry has already been written once, and
   * writing it a second time to read the first one back is the whole of what
   * the copy would do.
   */
  temporary?: boolean;
  type: 'photo' | 'video';
  /**
   * The MediaStore mime type, e.g. image/jpeg.
   *
   * Free: camera-roll always puts it on the node, with no 'include' entry and
   * so none of the risk that list carries. It is kept because the import flow
   * has no other way to name a file -- there is no DISPLAY_NAME and therefore
   * no extension -- and an extension can be derived from it.
   */
  mimeType?: string;
  /**
   * What to show in a grid.
   *
   * A photo is its own thumbnail, so this is undefined for one. A video is
   * not -- an Image cannot read a frame out of an mp4 -- so for a video this
   * is a JPEG of one frame, once there is one.
   */
  thumbUri?: string;
  filename: string;
  /** Size in pixels. May be 0, since imageSize is skipped as well */
  width: number;
  height: number;
  /** Bytes. Undefined on devices that do not report it */
  size?: number;
  /**
   * Video duration in milliseconds.
   *
   * Undefined for a gallery item: reading it there sends camera-roll through
   * MediaMetadataRetriever, and that path crashes, so it is left out of the
   * include list. A library item has it, read by our own native code from our
   * own copy, which is what lights the duration badge.
   */
  durationMs?: number;
  /**
   * Which folder a library item sits in, so a screen that found it outside a
   * folder -- the recent row, a search result -- can still open it in place.
   * Undefined for a gallery item, and for one in no folder.
   */
  folderId?: string;
  /** When it was taken or added, as a millisecond timestamp */
  createdAt?: number;
};

export type MediaPage = {
  items: MediaItem[];
  /** There are more pages after this one */
  hasNextPage: boolean;
  /** Cursor for the next page; pass it back as loadMedia's after */
  endCursor?: string;
};

/**
 * camera-roll reports node.type as a MIME string on Android (video/mp4) and
 * as 'image' / 'video' on iOS. Accept both.
 */
function isVideo(nodeType: string | undefined): boolean {
  return typeof nodeType === 'string' && nodeType.toLowerCase().includes('video');
}

/**
 * Read the gallery. Under partial access the system returns only the items
 * the user picked; nothing special happens here. We take what we are given,
 * and the permission layer decides whether to say the view is incomplete.
 */
export async function loadMedia(options?: {
  first?: number;
  after?: string;
}): Promise<MediaPage> {
  const result = await CameraRoll.getPhotos({
    first: options?.first ?? 60,
    after: options?.after,
    assetType: 'All',
    // Only 'fileSize'. This list was arrived at the hard way; do not add to
    // it casually:
    //
    // 'filename' -- the one that crashed us. The library implements it as:
    //
    //   if (includeFilename) {
    //     File file = new File(media.getString(dataIndex));   // dataIndex = MediaColumns.DATA
    //     image.putString("filename", file.getName());
    //   }
    //
    // DATA (_data, the real on-disk path) has been deprecated since Android
    // 10 and returns null for most media under scoped storage on Android 15.
    // new File(null) throws NullPointerException, nothing catches it, and the
    // process dies. dumpsys activity exit-info reports it as
    // reason=4 APP CRASH(EXCEPTION).
    //
    // 'playableDuration' and 'imageSize' -- these call
    // MediaMetadataRetriever for videos, and that code is broken too:
    //
    //   try { retriever.setDataSource(fd); }
    //   catch (RuntimeException e) { /* swallowed */ }
    //   try { Integer.parseInt(retriever.extractMetadata(KEY_DURATION)); }
    //   catch (NumberFormatException e) { ... }
    //
    // When setDataSource fails it calls extractMetadata anyway, on a
    // retriever with no data source. That throws IllegalStateException, which
    // the catch does not cover, so it goes uncaught and kills the process.
    // This device has no AV1 hardware decode, so one AV1 clip is enough.
    include: ['fileSize'],
  });

  const items: MediaItem[] = result.edges.map(edge => {
    const { node } = edge;
    const image = node.image;
    const seconds = image.playableDuration;

    return {
      uri: image.uri,
      type: isVideo(node.type) ? 'video' : 'photo',
      mimeType: node.type ?? undefined,
      // filename is always null (see the include comment above), so this
      // degrades to the media id at the end of the content uri. The real name
      // needs a MediaStore DISPLAY_NAME query, which we will write when the
      // import flow needs it.
      filename: image.filename ?? image.uri.split('/').pop() ?? 'unknown',
      width: image.width,
      height: image.height,
      size: image.fileSize ?? undefined,
      durationMs:
        typeof seconds === 'number' && seconds > 0
          ? Math.round(seconds * 1000)
          : undefined,
      createdAt:
        typeof node.timestamp === 'number'
          ? Math.round(node.timestamp * 1000)
          : undefined,
    };
  });

  return {
    items,
    hasNextPage: result.page_info.has_next_page,
    endCursor: result.page_info.end_cursor,
  };
}

/**
 * A duration for the thumbnail badge: m:ss, or h:mm:ss past an hour.
 *
 * Minutes alone would print a two and a half hour film as 149:34, which is
 * a number to work out rather than read.
 */
export function formatDuration(durationMs: number): string {
  const total = Math.round(durationMs / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const ss = String(seconds).padStart(2, '0');
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${ss}`
    : `${minutes}:${ss}`;
}
