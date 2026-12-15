# What is left to build

Written 2026-12-15, after the eight MVP items were finished. Each entry says
what the state actually is, not what it ought to be, and whether it needs a
native rebuild or only a JS reload.

## Done on 2026-12-15, all without a rebuild

### Library search
The magnifying glass opens a field. Names are matched with `LIKE` over
`assets`, escaped so a name containing a % or a _ matches itself, and the
query excludes private folders by the same clause the counts use -- searching
is not a way around a folder lock. Typing is collapsed into one query 200ms
after it stops, and an answer whose term is no longer in the field is
dropped, since a slower query for "ab" could otherwise land after the one for
"abc" and replace it. The folder grid narrows to matching names at the same
time, so one field answers both "where is that file" and "where is that
folder".

### "Recently added" is its own screen
It was a strip on the library, which put the last few pictures on the front
page whether or not anyone had asked to see them. It is reached from Settings
now, so looking at them is a decision, and `loadLibrary` no longer queries
for them at all.

Each tile opens the player or the photo viewer in the folder the item lives
in, so paging through its neighbours still works. Items in no folder use the
Uncategorised id, as every other screen does.

Those tiles also drew the file itself, which for a video is an mp4 an
`Image` cannot read -- every video was a blank square. They use the
thumbnail where there is one now.

### Pinch to zoom on video
ExoPlayer drew into a SurfaceView, which is its own compositing layer and
ignores a parent transform -- nothing above it could have scaled it.
`viewType={ViewType.TEXTURE}` moves it into the view tree, where it moves
with its parent like anything else.

That is a real cost, not a free switch: a TextureView adds a composition pass
on every frame, for every video, whether or not anyone zooms. The mode cannot
be changed without rebuilding the player, which would restart playback, so it
cannot be turned on only when a pinch begins. If battery or 4K playback
suffers noticeably, the answer is to make it a setting rather than to pick the
other default blindly.

No rebuild was needed after all. `viewType` is an `@ReactProp` on
react-native-video's own view manager, registered at runtime and already in
the installed app.

The gestures live in `ZoomableSurface`, which wraps arbitrary children --
the video surface cannot use `ZoomablePhoto`, which renders an `Image` of
its own. The two now hold the same arithmetic. The photo could move onto the
new component later; it was left alone deliberately, having only just been
got working.

It claims no double tap. The player reads one itself, as a pause, and a
second opinion about what two taps mean would have taken that away. A tap is
handed through exactly as the `Pressable` it replaced handed it through, so
that logic is untouched. Zoom resets on a new video and on entering or
leaving full screen, since the room to push a magnified frame around differs
between a 16:9 slice and the whole window.

Two things to watch when using it, both at risk from adding a gesture layer
over the surface: dragging the progress bar, and the double tap that pauses.
Hit testing should give the bar its own touches, since it is a sibling drawn
on top rather than a descendant, but that is reasoning rather than a test.

### Transport streams are moved into mp4 on sight
Setting `CLOSEST_SYNC` changed nothing on this phone, and the reason was in
the library rather than the code: of eleven videos, nine were MPEG-TS cut out
with FFmpeg and the tenth was not a video at all. The format carries no index,
so a player estimates a byte offset from the bitrate and scans the stream for
a sync byte, and no seek mode avoids that. The same gap explains why no video
in the library had a length: `MediaMetadataRetriever` cannot read one out of
a container that does not store it.

`RepackModule` moves the tracks into an mp4 with `MediaExtractor` and
`MediaMuxer`. No decoder runs and no quality is lost -- the samples are
copied across and the container around them is replaced, which costs one read
and one write of the file. mp4 then has the sync-sample table that makes a
seek a lookup and the duration the badge needs.

Three bytes decide whether a file is one: a transport stream is 188-byte
packets each opening with 0x47, so three of those at that spacing is the test,
and anything else comes back untouched. `addTrack` aborting the whole rewrite
is deliberate -- mp4 cannot hold AC3, and a file that seeks slowly beats one
that has lost its sound. Samples are shifted so the first lands at zero, by
one offset for every track, because a stream cut out of a broadcast rarely
starts there and mp4 would keep the gap.

The source is deleted by the caller, after the row has been pointed at the
mp4, so a process killed in between leaves a row with a file rather than a row
with nothing. Before that the native side checks the last timestamp written
against the duration the extractor reported: a transport stream damaged
partway through reads as a clean end of file, and without that check a
rewrite that stopped early would take the only whole copy with it.

Existing files are converted a file per folder read. `fillVideoGaps` returns
as soon as one is done, because the rows it was given still name the file that
has just been replaced; the caller reads again and the chain carries on until
there is nothing left. Files that cannot be rewritten are remembered for the
session, or one of them would sit at the front of a one-file queue forever.

### Dragging the progress bar answers at once
Seeking felt one to three seconds behind: the sound arrived where the thumb
was dropped and the picture followed later. Not the gesture layer, and not
the TextureView. ExoPlayer seeks exactly by default --
`SeekParameters.DEFAULT` is `EXACT`, read off the media3 bytecode rather
than remembered -- so it finds the keyframe before the requested position and
decodes forward to it a frame at a time. Audio has a sync point almost
everywhere and starts immediately. The gap between the two is the whole of
the lag.

`CLOSEST_SYNC` stops at the nearest keyframe instead, so the picture appears
at once and lands up to half a keyframe interval from where the thumb was let
go. A response that is always immediate beats one that is always exact, which
is why every phone player does it this way. A tolerance window was the other
option and was turned down: snapping only when a keyframe happens to be close
makes the lag unpredictable, and unpredictable is worse than consistently
slow.

react-native-video never sets these, but it does hand out the player, so
`FastSeek` implements `RNVExoplayerPlugin` and sets it on each one as it is
created. Nothing is patched or forked. media3 is `compileOnly` in the app
module: the library declares it as `implementation` so it is absent from this
module's compile classpath, while being present at runtime from the library
itself -- declaring it normally risks pinning a second version.

MPEG-TS files stay slow whatever is set. The format carries no index, so the
position is estimated from the bitrate and the stream scanned for a sync
point.

### Paging between photos, and comic mode
Swiping to the next photo had stopped working, and the archive was not to
blame for that either: the pan gesture added with pinch-to-zoom was enabled
on every photo, and a gesture that is enabled claims the touch even when its
handler returns straight away, so the pager never saw the drag. It is
switched off entirely until there is something to move.

Comic mode, off unless turned on from the photo menu, reads pages instead:
a swipe up goes on and a swipe down goes back, the way a vertical pager
moves, while the left and right thirds read as a direction of travel -- left
back, right on. The middle still shows and hides the chrome. Sideways swiping
keeps working too: the vertical gesture only activates once a finger has gone
far enough up or down, and gives up if it goes sideways first, so the pager
underneath still gets those drags with the page following the finger. The
swipes and taps are read inside `ZoomablePhoto` rather than by a layer over
the top, which would have taken the pinch and the double tap with it.

The two sets disagreeing is deliberate. Up-for-back was tried first, as
asked, and swapped after it was used: a page that does not follow the finger
reads as wrong however it is described.

### Order within one import

A batch used to come out backwards, with clumps of it scrambled. Two causes,
both at display time rather than in the archive: `position` was ordered on but
never written, so every row held its default of 0 and the column did nothing,
leaving `imported_at DESC` as the only key -- which reverses a run. And
`Date.now()` per file is accurate to the millisecond, so files in one run
shared a value and had nothing left to order them; SQLite gives no guarantee
for rows whose sort keys tie, which was shown by the same query answering
`002 003` and then `003 002` once an index was added.

Now one stamp covers a whole import and `position` carries the index within
it, ordered `imported_at DESC, position ASC`. A newer import still comes
first, and inside each one the order is the order it was handed: a zip's entry
order, or the gallery selection. Rows imported before this keep the order they
have -- what they were given is not recorded anywhere, so there is nothing to
restore them from.

### Backing out of an import
Leaving the screen stops the run after the file in flight, and a stopped run
no longer asks to delete the originals. That request is a system dialog, so
it used to appear over whatever screen the user had moved to, about an import
they had walked away from. What was already copied and recorded stays.

## Known gaps

### A file in this library hides a stream behind a PNG header
A 3.4 GB item came in from the gallery picker as video/mp4 and opens with a
complete 1x1 PNG: signature, IHDR, IDAT, IEND, 70 bytes in all. What follows
is a real transport stream, and not approximately -- 5578 consecutive packet
positions from byte 70, every one of them carrying the sync byte, with none
missed. Something put it in the gallery behind an image header because that
is what a gallery will accept, and MediaStore repeated the video/mp4 it was
handed.

So it is a video, it is wanted, and the earlier note calling it "not a video"
was wrong. `transportStreamStart` looks for the stream rather than assuming
it begins at zero, and `setDataSource(fd, offset, length)` opens the
extractor past the prefix, so the rewrite treats it like any other stream. It
is the only file of the eleven with a prefix; the other ten start at zero.

Twenty aligned packets are required before a position counts. Three, which is
what this first used, is far too weak to put a file through a rewrite on: one
byte in 256 is 0x47 by chance.

## Larger

## Decided against

The owner ruled both of these out on 2026-12-15. They are written down so
they are not picked up again as oversights.

### Subtitle and audio track selection
Not wanted. `react-native-video` exposes the tracks and the player could
offer a menu for them, but nothing in the library being watched needs one.

### A fallback for formats media3 cannot decode
Not wanted. A second engine means VLC, which is a large dependency, and the
app is not worth that weight for the few files it would rescue.

The consequence is deliberate and worth stating plainly: anything this phone
has no decoder for will never play here. AV1 above all, since the chipset
has no hardware support for it. `onError` showing a message is the final
behaviour for those, not a placeholder.

## Not yet exercised

### Partial gallery access
`MediaAccess` has a `'partial'` state and `PickerScreen` draws a warning card
for it, but that path has never run on the test device: it grants full
access. It is written and unverified, which is not the same as working.

## Open questions in the plan document

Five suggestions are still waiting for a decision at
https://claude.ai/artifact/MuTQjZqVdjo5kfrEaCDsMa -- the share-into-app
section, a format test list item, an MVP checklist item, and two wording
changes about progress and backgrounding.

## Unpacking a zip: built 2026-12-15

Shared in rather than picked: `application/zip` and
`application/x-zip-compressed` are in the `SEND` and `SEND_MULTIPLE` intent
filters, so a zip can be shared into the app the way photos already are.
`application/octet-stream`, which some file managers send instead, is
deliberately not accepted -- it would put this app in the share sheet for
every file Android cannot identify. A zip from one of those apps will not
offer the player, and that is the trade.

`ZipModule` unpacks to a directory outside `MEDIA_DIR`, and the importing
screen adds what came out to its list before the ordinary import runs. So a
file out of an archive is named from its mime type, thumbnailed, measured and
given a row by exactly the same code as a gallery import, and none of that
code knows archives exist. The contents are written twice, once unpacked and
once copied, which is the price of there being one import path rather than
two.

Entries are never written to the path the archive asks for. The name is cut
down to its last segment and stripped to characters a file system cannot read
as structure, then used under a directory this code chose, so `../../` is not
checked for but cannot be expressed. Fourteen hostile entry names were run
through that reduction, including Windows separators, a null byte and a bare
`..`; none produced a path outside the destination.

An encrypted archive fails every entry, and `java.util.zip` does not say why.
The screen reports that nothing could be read and that it may be password
protected, rather than claiming the zip was empty.

### What was considered and not done

Feasible, and it fits what is already here.

**No new dependency.** `java.util.zip.ZipInputStream` is part of Android. The
app already carries its own native modules for thumbnails, export, screen
orientation and the folder lock, so one more is the established way here
rather than a new idea.

**Getting the zip in.** Two ways, and they are independent:
- Add `application/zip` to the `SEND` intent filters in the manifest, so a
  zip can be shared into the app the way photos already are.
- A file picker (`ACTION_OPEN_DOCUMENT`), for a zip already on the phone.

**What happens then.** A folder named after the zip, and every image or
video inside it imported into that folder as an asset, exactly as a gallery
import does: copied into the app's own storage, given a name with a real
extension, thumbnailed and measured. Entries that are not media are skipped.
The existing importing screen already shows per-item progress and can be
reused.

**Two things that need care.**
- *Zip slip.* An entry may be named `../../somewhere/else`. Every extracted
  path has to be resolved and checked to be inside the destination before
  anything is written. This is the one way a zip feature becomes a security
  hole, and it is easy to get wrong.
- *Encrypted zips.* `java.util.zip` cannot read a password-protected or
  AES-encrypted archive. Those would need zip4j, a real dependency. Without
  it the honest behaviour is to detect one and say so, not to fail halfway.

**What it does not solve.** A zip is a container, so the files inside have
whatever formats they have. A zip of AV1 clips still will not play on this
phone.
