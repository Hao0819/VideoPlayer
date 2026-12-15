# What is left to build

Written 2026-12-15, after the eight MVP items were finished. Each entry says
what the state actually is, not what it ought to be, and whether it needs a
native rebuild or only a JS reload.

## Small, JS only

### Library search
The magnifying glass in the library header is drawn and has an accessibility
label, but its `Pressable` has no `onPress`. Nothing happens when it is
tapped. Searching by file name over `assets` is a `LIKE` query; the screen
needs a text field and a filtered list.

### "Recently added" is not tappable
Each tile in that row is a plain `View`. Tapping one should open the player
or the photo viewer, as the grid does.

### Backing out of an import
Leaving the importing screen part way through lets the run finish with
nothing on screen, and the system delete dialog then appears over whatever
screen the user moved to. It should either be cancelled on the way out or
held until the screen is back.

## Larger

### Pinch to zoom on video
Photos have it. Video does not, and it is a different job: ExoPlayer draws
into a SurfaceView on Android, which cannot be transformed, so it has to be
moved to a TextureView first. The player's existing tap, double tap and
full screen gestures then have to be arbitrated against the pinch. Needs a
rebuild.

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
