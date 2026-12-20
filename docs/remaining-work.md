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

### Picking a zip off the phone
The second of the two ways into the zip import, and the one that was left
undone. A share covers a zip that arrives in a chat or a mail; it does not
cover one already sitting in storage, because the share filters leave out
`application/octet-stream` and several file managers send exactly that, so
those apps never offer this one at all.

No native code and no rebuild: `pickFile` is part of `react-native-fs`,
which has been a dependency since the first import landed, and it is backed by
`ACTION_OPEN_DOCUMENT` -- the contract the manifest comment wanted for
persistable access. Cancelling resolves with an empty list rather than
rejecting, so backing out is not an error. `ZipModule.extract` already opens
its input through `contentResolver`, so a `content://` uri from the picker
needs nothing special.

octet-stream is accepted by the picker although the share filters refuse it.
The objection there was share-sheet pollution for every file Android cannot
identify, and none of that applies to a file the user walked to and chose; a
wrong pick is read, found to hold no media, and reported as such.

The destination chosen in the bar applies to a zip as much as to a gallery
pick. The zip is left where it is -- not a MediaStore item, so it could not be
removed anyway.

### Stop did nothing, zip order, and shares that vanish
Reported together on 2026-12-16, from the release build.

**Stop import.** The button label read `stopRequested.current` while
rendering. That is a ref, and changing a ref redraws nothing, so the "Stopping
after this file" text written for exactly this moment could never appear. The
import itself did stop, but only after the file in flight, and for a large video
that is a long wait with no sign the button had been pressed. Now there is state
as well: the button dims and says it is stopping, with a line saying why it is
not instant. A stop pressed while a zip is still being unpacked is honoured once
unpacking returns, before anything is copied. The copy of a single file cannot
be aborted -- `copyFile` has no way to -- so that wait remains.

**Zip order.** Not the app's doing, and not something another unzip tool
avoids: a zip stores its entries in whatever order the program that wrote it
added them, and every extractor reads them back in that order. Entries are now
sorted by name, a character at a time so that 2 comes before 10 and a.jpg
before a1.jpg, within each archive. `compareNatural` is tested against eight
cases including digit runs too long for a number. If the order wanted is not
the name order -- modification time, say -- that is a different sort and needs
the entry timestamps, which are not read yet.

**Shares from a hidden album.** The cause is not known. A share whose
provider reported no type, or application/octet-stream, was dropped without a
word, which looks the same as the share never having arrived, and a gallery's
hidden albums are served by a provider of their own. The type is now taken from
the provider, then the intent, then the file's extension, then the intent's
wildcard; and anything still refused is reported on the importing screen with
the type it gave. If that screen appears with a type in it, that is the
answer. If the app is not offered in the share sheet at all, or the
gallery blocks sharing out of a hidden album, nothing here can change it.

### Backing out of an import
Leaving the screen stops the run after the file in flight, and a stopped run
no longer asks to delete the originals. That request is a system dialog, so
it used to appear over whatever screen the user had moved to, about an import
they had walked away from. What was already copied and recorded stays.

## Do not try this again without reading this first

### Remuxing transport streams to mp4 destroyed five videos
Reverted. It truncated every file it touched to about ten seconds and deleted
the original, which was the only copy. 3.4 GB became 2.9 MB; 180 MB became
751 KB. Five of eleven videos, gone.

The rewrite itself stopped early -- `MediaExtractor` on these streams gave up
long before the end of the file. That alone would have been survivable. What
made it destructive was the guard written to catch exactly this:

    if (durationUs > 0L && lastUs < durationUs * 9L / 10L) throw ...

`durationUs` comes from the extractor, and for these files there is no such
value, so the condition was false and the check never ran. The reason there is
no value is written two sections up in this very document: a transport stream
does not store its duration, which is why none of these videos had a length in
the first place. The guard depended on the thing whose absence was the whole
problem.

Anything of this shape needs, before the original is deleted:

- A length measured from the output, not from the input. Open the mp4 that was
  just written and ask it.
- A comparison that fails closed. No duration to compare against means do not
  delete, rather than delete anyway.
- The original kept until the user has seen the result and said so. Disk is
  cheap and these files are not replaceable.

`MediaExtractor` reading a transport stream short is the finding to start
from next time, not the container swap, which was never the hard part.

## Open: the picture lags after a seek on mp4

Dragging or tapping the progress bar puts the sound at the new position at
once and the picture a moment later. Reported on mp4 files, so it is not the
transport stream problem. Ruled out: the bar seeks once on release, not
continuously; `FastSeek` is registered and the library does call
`onInstanceCreated` right after it builds the player, so
`SeekParameters.CLOSEST_SYNC` is in effect. Not ruled out: the TextureView
added for pinch-to-zoom, the hardware decoder's restart after a flush, and
very sparse keyframes. The installed app is a release build, which is not
debuggable, so `run-as` cannot read the video files to measure their keyframe
spacing. The test that separates the first from the rest is the same file with
`viewType={ViewType.SURFACE}`.

## Larger

## Decided against

The owner ruled these out on 2026-12-15. They are written down so they are
not picked up again as oversights.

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

### Encrypted zip archives
Not wanted. `java.util.zip` cannot read a password-protected or
AES-encrypted archive and zip4j is a real dependency. The behaviour stays as
it is: every entry fails, and the screen says nothing could be read and that
it may be password protected, rather than claiming the zip was empty.

### Checking an imported file is the kind it claims to be
Not wanted. The 3.4 GB item that came in as video/mp4 behind a PNG header
would have been caught by reading the first bytes and comparing them with the
declared type, for the cost of one short read. Raised and declined; an import
goes on trusting what the gallery reports.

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

## Converting a transport stream to mp4 (restored 2026-12-17, not yet seen working)

Player menu -> "Convert to mp4", offered only when the file's bytes are an MPEG
transport stream. `RemuxModule.kt` uses Media3's Transformer, which copies the
audio and video across without re-encoding, and `Mp4Config.kt` then repairs
what the writer got wrong. The mp4 is a new file and a new row beside the
original; the original is never touched. The result must be at least 75 % of
the original's size and report a length, or it is removed and nothing is added.

**Why it failed twice, and the cause that was found on the third look.** Two
converted files played as green, broken pictures, in this app and in the
phone's own player. Three defects were found in the writer's output:

1. An avcC with no SPS or PPS and a wrong level, because a transport stream
   keeps those inside the video.
2. Decode times that were nonsense (1710 of 2343 frames 9 ticks apart, 505
   four frames apart), so a player judged every frame late and dropped them.
3. **A PPS one byte short.** The source has `68 eb 8f 2c`, the mp4 has
   `68 eb 8f`; the other file lost its last byte, `2c`, the same way. A PPS
   followed by a three-byte start code (00 00 01) loses its final byte, which
   carries the last settings and the stop bit, and the decoder then reads the
   picture parameters wrongly. This is what made the 2-hour file green even
   with defects 1 and 2 out of the way. It was in the data the whole time: the
   first-frame comparison printed "PPS 4 bytes in the TS, 3 in the MP4" and it
   was put down to a parsing quirk. The rule (three-byte start codes lose a
   byte) is inferred from two files, not read from the muxer's source.

All three are repaired after the conversion. The PPS is read back whole from
the source stream and written into avcC; each keyframe's own damaged copy is
overwritten in place with a filler NAL of the same length, so nothing in the
file moves.

Verified on the small file with the real Kotlin code: avcC holds the whole PPS
(`68ebecb22c`), all 30 damaged in-band copies are filler, every sample still
frames exactly, and the only bytes changed in mdat are those 30 four-byte NAL
bodies. A second run changes nothing. Not verified: that the phone now draws
the picture, because the decoder was never observed directly. The big file,
which is the one that matters, has not been converted with this build.

If it is still green: export the converted file to the gallery and open it in
the phone's own player; that separates the file from this app.

Untested: whether Transformer reads a whole damaged stream (22242 has about
1.9 MB of garbage at its end), HEVC (an empty hvcC is reported and the
conversion discarded, not patched), and how long a 4.7 GB file takes.

## Seeking a transport stream from a keyframe index (written 2026-12-17, not yet seen working)

A TS has no table of contents, so ExoPlayer lands on an estimated byte and the
picture can only start at the next keyframe, 2.5 to 7.6 s after the target
while the sound starts at the target. `TsIndex.kt` reads a whole file once and
records each video keyframe's time and byte (a video PES start with the
random-access flag or an SPS/IDR in its first packet). `IndexedTs.kt` wraps
the stock TsExtractor, hands ExoPlayer a seek map built from that list, and
passes each seek down with the keyframe's own time. `FastSeek` swaps it in for
local `.ts` files. The index is built on the first open, which waits for it for up to 20 s (a
4.4 GB file took 7.8 s on the test phone), and is saved under `files/tsindex/`.

Checked on the PC with the real scanner: the 94 s file gives 30 keyframes, the
same count as the converted mp4's sync samples, every position a video PES
start, times equal to the mp4's except a constant 80 ms the mp4's own timeline
has. The first 500 MB of the 2 h file gives keyframes 8.4 s apart, matching what
the trace showed. **Not checked:** that ExoPlayer reads correctly from those
bytes. That is the part with the most doubt, in two places: hiding the input
length is meant to stop the TsExtractor building its own binary-search seeker,
and if it does not, the seeker will override the byte this asks for; and the
timestamps after a seek come from the time passed to `seek`. The trace
(`files/seektrace.txt`) shows both: "indexed seek: target -> keyframe" lines,
and the first frames' times after each seek, which should now be at or just
after the target rather than seconds past it. If a TS stops playing, set
`USE_TS_INDEX` to false in `FastSeek.kt`.

A damaged stream (22242, about 1.9 MB of garbage at the end and stray bytes
inside) is scanned by resynchronising on three 0x47 in a row; whether that
file ends up seekable is untested.

## Folders inside folders (written 2026-12-20, not yet seen running)

`folders.parent_id`, migration 4, null for the top level the way a null
`folder_id` on an asset is Uncategorised. SET NULL on delete, to match what
deleting a folder does to its assets: its subfolders come back up to the top
level rather than disappearing with everything in them.

`listFolderSummaries(filter, parentId)` lists one level. Counts and covers
reach down the whole branch through a recursive CTE, so a folder holding
nothing but subfolders does not read as empty -- **except through a locked
folder, which the CTE does not walk into**: counting a locked folder's items
into the folder above it, and drawing its thumbnails on that folder's cover,
would put its contents on the library page, which is what locking it is for.

`setFolderParent` refuses to put a folder inside itself or inside one of its
own descendants, which would cut the branch off from the top level where
nothing could reach it again. The move sheet also hides those destinations,
but the guard in the query is what makes it true.

The move sheet lists every folder at once by full path rather than walking
down a level at a time: a destination three levels deep would otherwise be
three taps away from a sheet whose whole job is one tap. The import
destination picker lists paths for the same reason.

`useFolderUnlock` came out of LibraryScreen so the folder screen can use it:
a locked folder listed inside another would otherwise have opened on a tap
with nothing asked.

Checked on the PC against synthetic databases with node:sqlite, not on the
phone: the whole migration chain on a fresh database and on one at version 3
holding rows (existing folders come out at the top level, assets untouched,
the foreign key enforced, deleting a parent lifts its child and drops its
assets to Uncategorised); descendant counts, covers and the filter; the
locked-folder exclusion; and the cycle guard in all three directions.

**Not checked:** any of it on the phone, and the look of the subfolder rows.
Nothing re-sorts a folder's subfolders -- they come out in creation order,
like the library.

## A shared zip that did nothing (written 2026-12-20, not yet seen running)

The app was in the share sheet, was tapped, and then behaved exactly as if it
had not been. The manifest and the mime types were never the problem, since
the app was listed; the uri was.

`SharedMedia` only ever read `EXTRA_STREAM`. A sender does not have to put
it there: many file managers and transfer apps attach the file as ClipData,
which is what carries the read permission, and set no extra at all. With no
uri found, `extract` returned null and the share ended there without a word.
It now reads EXTRA_STREAM, then ClipData, then the intent's data, keeping the
order and dropping repeats, since Android's own share sheet fills ClipData in
from EXTRA_STREAM and the same uri arrives twice.

ACTION_VIEW is declared for the two zip types, so "open with" works on a zip
a transfer app has saved. Not for photos or videos: claiming VIEW for those
would put this app in the list every time a picture is opened anywhere on the
phone, in exchange for a second way to do something the share sheet already
does. `application/octet-stream` is still refused in the manifest, for the
reason `ARCHIVE_TYPES` gives.

A share that reaches the app with no uri at all now opens the import screen
saying so, rather than doing nothing: it is the one case where silence cannot
be right, and it is also the only way to tell this apart from the share never
arriving.

### The intent, as it actually arrived

Confirmed on the phone, from the sending app in question (PikPak):

    act=android.intent.action.SEND typ=application/zip flg=0x13000003
    cmp=com.junha.mediaplayer/.MainActivity
    clip={application/zip=1 {U(content)}}

No `(has extras)`, anywhere in the dump: the intent carries no extras at all,
so `EXTRA_STREAM` was never set. The file is only in ClipData. The flags do
include FLAG_GRANT_READ_URI_PERMISSION, so the uri was readable the whole
time -- it was simply never looked for. The chooser's own copy of the intent
has the same shape, so this is how the sending app built it, not something
the share sheet dropped on the way.

### Reading the phone's log on this device

Don't bother: this Honor phone returns nothing useful. `adb logcat -b system`
is empty, `-b all` carries only MediaTek power and radio daemons, and even a
line written by `adb shell log` does not come back. App and framework tags
are filtered out entirely.

What works instead, with no debug build and no logging at all:

    adb shell dumpsys activity recents

The task that a share created keeps the intent that started it, printed in
full -- action, type, flags, and the ClipData summary. That is where the
intent above came from.

**Not checked:** the fix itself on the phone, only the cause.

## A zip inside a zip (written 2026-12-20, not yet seen running)

`zip` was not in `mediaExtensions`, so an inner archive counted as "not a
picture or a video" and was thrown away with everything in it. A zip holding
one zip per episode imported nothing at all and said the archive had no
media in it, which was true of the entries it looked at and useless as an
answer.

`unpack` is now recursive, down to `MAX_DEPTH` = 4. An inner archive is
written out whole before being read, because ZipInputStream reads in one
pass: there is no stepping into an entry while the stream around it is still
being walked. It is deleted as soon as its contents are out.

Two ceilings, because recursion is what makes a zip bomb reachable here:

- **Depth.** A zip can hold itself. Without a limit that is a loop.
- **Bytes.** A zip says nothing trustworthy about what it will become --
  entries streamed with a data descriptor report a size of -1, so there is no
  ratio to check -- and an archive built to expand a thousandfold is a known
  thing. The ceiling is the free space less 512 MB, because that is the limit
  that actually matters: an honest 60 GB archive of films and an archive
  built as a weapon both end with a phone that cannot write anything. Running
  out says so in its own words, since freeing space and sharing again is
  something the user can actually do, unlike with an encrypted zip.

The bytes an inner archive took are not refunded to the budget when it is
deleted, which errs towards stopping early.

### Order, which nesting broke open

Entries were sorted by `safeName`, the last path segment. Every episode calls
its first page the same thing, so that laid page 1 of every episode before
page 2 of any of them. Checked with the project's own `compareNatural`:

    before: ep10/01, ep2/01, ep1/01, ep10/02, ep2/02, ep1/02, ep2/10
    after:  ep1/01, ep1/02, ep2/01, ep2/02, ep2/10, ep10/01, ep10/02

The native side now also returns `sortName`, the entry's whole path under the
names of the archives it is nested in (`season/ep2.zip/01.jpg`), and the sort
uses that. It is compared and never used as a path, so it keeps its
separators. This also fixes plain zips with folders in them, which were
interleaved the same way and always had been.

**Not checked:** any of it on the phone. Only the sort was run for real; the
recursion and both ceilings are compile-checked and reasoned about, no more.

## Filing an import (written 2026-12-20, not yet seen running)

Everything shared in landed in Uncategorised with no way to say otherwise:
the gallery picker has a destination row, but a share passes
`targetFolderId: null` from App.tsx and the import screen offered nothing.

The choice is now offered **after the run, not before it**, which is not
quite what was asked for. Before is not available: the import starts the
moment the screen appears, and a share arrives with no screen in between to
ask anything at all. Asking at the end also means the choice is made knowing
how much actually got in, which for a zip is not knowable in advance.

`ImportOutcome` carries `assetIds`, the rows the run created, because
nothing can work that out afterwards -- an import adds to whatever is
already in Uncategorised, so "what just came in" is not a question the
library can answer once the run is over. The button hands them to the
ordinary move sheet, so a new folder and copying instead of moving are both
already among the answers.

### Offering a folder the moment it is made

The move sheet remembers the folder ids it is showing before it opens the
new-folder sheet, and on coming back offers the one that is new as the
destination, which opens Move here / Copy here straight away.

By what was there, not by asking the sheet what it made: the sheet writes to
the database and closes, telling nobody, and a route param coming back would
have to survive the user cancelling, making two folders, or making none.
Only when exactly one is new, since guessing wrong puts files somewhere
nobody chose. Not offered for a folder move, where picking a destination acts
at once instead of asking -- that would move the folder without being told to.

**Not checked:** any of it on the phone.

## What a folder of folders looked like (written 2026-12-20, from a screenshot)

Three things, all in the first build of nested folders.

**"This folder is empty", under a subfolder holding 114 items.** The empty
card keyed on the item list alone. A folder whose contents are all
subfolders is not empty, and the card sat directly beneath the thing that
proved it. The error card still shows when the read failed.

**"0 videos, 0 photos", over the same.** True of the folder's own items and
useless as a summary. It says how many folders too when there are any.

**Subfolders were rows: a glyph, a name, a count.** The reasoning was that a
row says "there is another level in here" where a second grid of cards would
read as one grid changing shape. Wrong: a folder is the same thing at either
level, and the cover is most of how one is recognised, so a row of names
made the user read where they could have looked. They are the library's
FolderCard now, two to a row, chunked rather than given to a second list --
a list inside another list's header scrolls badly and measures worse.

### A parent's cover comes from its first subfolder

Covers were gathered from the whole branch newest-first, so a folder holding
only folders took its cover from whichever subfolder was filled most
recently. The CTE now carries `branch_at`: which of the root's own
subfolders an item sits under, 0 for whatever is directly in the root,
carried down unchanged however deep it goes. The cover order is then: the
cover picked for this very folder, then subfolder by subfolder in the order
they were made, and inside each the cover picked for it, then its newest.

Checked against a synthetic database shaped like the screenshot -- a folder
with nothing of its own, a first subfolder with a chosen cover, and a second
filled later:

    before: later/2, later/1, wife/2, wife/7
    after:  wife/7 (the cover it was given), wife/2, wife/1, later/2

**Not checked:** any of it on the phone.

### Folders inside a zip become folders in the library

Done. Each entry comes back carrying `folderPath`, the folders it sat in,
and the import makes or finds each one under the destination. An archive is
itself a folder, named from its display name without the extension, and an
archive inside an archive is a folder under whatever folders held it.

Folders are made the first time something needs one, not up front, so an
archive that turns out to hold nothing readable leaves none behind. A name
that already exists directly under the same parent is reused, so importing
the same archive twice adds to what it made the first time rather than
building a second set beside it. Matched on the exact name, since two
folders a person made and called nearly the same thing are two folders.

An inner archive's folder name comes from the raw entry name, not from
`safeName`: that has already replaced everything outside A-Z0-9._- with an
underscore, which is right for a path on disk and would have turned
精灵老婆.zip into a folder called `____`.

#### Wrapper levels are dropped

589.zip holding a directory also called 589 would be 589 inside 589, and a
zip whose only content is another zip would be two folders deep before
anything is in them. Neither is a thing anybody filed; they are how an
archive gets made. The collapse runs while every path shares its first two
names, so it stops the moment a level holds more than one thing. Run against
the real shapes:

    589.zip, flat                     589                  -> 589
    589.zip > 589/                    589 / 589            -> 589
    kakao.zip > 精灵老婆/              kakao / 精灵老婆      -> 精灵老婆
    outer.zip > inner.zip > a/, b/    outer / inner / a,b  -> inner / a,b
    one zip > three episodes          剧 / 第1,2,3集        unchanged
    root files and a folder           x and x / 附录        unchanged

The import screen stops offering "put these in a folder" when a run made
folders: the archive has filed itself, and putting the lot in one folder is
exactly the undoing of that.

**Not checked:** any of it on the phone. Only the collapse was run for real;
the Kotlin that builds the paths is compile-checked and no more.

## Why importing was slow (written 2026-12-20, not yet seen running)

The question was what import speed depends on. Reading the path through,
it depended far more on how many files there were than on how big they
were, and three of the four reasons were avoidable.

**The progress list was not virtualised.** A FlatList inside a ScrollView,
scrolling off, no height of its own. A list works out which rows to keep
mounted from the window it can see; given unbounded height inside a
scroller there is no window, so it kept every row -- and every row holds an
`<Image>` of the file being imported. Three hundred files meant three
hundred pictures decoded at once. The list is the page now, with the rest
as its header and footer.

No getItemLayout, though the rows are a fixed height: its offsets are
counted from the start of the content and the scroll position is not, so
with a header this tall the window it works out is off by that much.
Measuring costs one layout per row, for the rows on screen only.

**Two progress reports per file, each redrawing that list.** Six hundred
redraws for three hundred pictures whose copies were over in milliseconds,
so nobody could read any of it. Reports are now 100 ms apart at the
closest; the one that ends a run is forced through, or the screen would
finish showing a moment that is no longer true.

Those two together were the square term: the work grew with the square of
the number of files, which is why an archive of small pictures crawled
where one large video did not.

**An archive's bytes were written twice**, once into the unpacking
directory and once by the copy, so a 2 GB archive wrote 4 GB. An unpacked
entry is marked `temporary` and moved instead -- a rename on the same
disk, where no bytes move at all. It is given as a path and not a uri:
the library strips the prefix itself but percent-decodes what is left.

**Every row committed on its own with synchronous=FULL**, which under WAL
flushes the disk's cache on each commit: three hundred flushes for rows
totalling a few tens of kilobytes. NORMAL leaves the flush to the
checkpoint. What it gives up is the most recent commits in a power cut or a
kernel panic -- an app that crashes or is killed loses nothing, since the
WAL is written by then -- and what that costs is an import's last few rows,
whose files are still on disk and can be imported again.

The inserts were left one per file rather than batched: a row is written
only once its file is known to be on disk, and a batch would mean files
imported with no row pointing at them if the run died.

**Not checked:** none of this was measured, before or after. It is read off
the code, and the phone has yet to run any of it.

## Finding a folder, and choosing what an archive does (2026-12-21)

**Search in the move sheet.** Matched against the whole path, so either half
of "真白 / 第二季" finds it. In JavaScript, not a query: every folder is
already loaded, and a query per keystroke would be slower than looking at an
array. Shown only past eight folders.

**Pinning stores when, not a flag** (migration 5, `pinned_at`). That gives
the pinned folders an order of their own and a way to change it: pinning one
again moves it back to the front. Pinned first everywhere folders are
listed, except `listFolderTree` -- the move sheet -- which stays in path
order so a child is never drawn above its parent; search is what finds
things there. Uncategorised stays above everything, pinned folders included,
since it is put at the front in `library.ts` and never comes from the query.

Checked on a synthetic database: migration from version 4 with rows, then
pin, pin another, re-pin the first, unpin.

### Whether an archive brings its folders

Automatic folders took a choice away: every archive made one, so nothing out
of an archive could land in Uncategorised, which until then was the only
place it went. The import screen now asks before anything starts, and only
when the batch holds an archive -- otherwise there is no structure to build
and nothing to decide.

Two answers, not three. Picking a particular folder is not offered here
because it already exists one step later: a run that built no folders ends
with "put these in a folder", which opens the move sheet, which now has
search. Listing every folder in a sheet that cannot scroll would have been
the third answer, and it would have run off the bottom of the screen.

**Not checked:** any of this on the phone.

## The library's own folder actions, and a continuous comic reader (2026-12-21)

### Four actions that no longer need the folder opened

Rename, pin, cover and delete sit behind dots on the card. The cover still
opens the folder -- it is picked from what is inside -- but it opens
straight into choosing, through a new `chooseCover` route param.

Holding a card down starts a selection; moving is all the bar offers, since
the rest of the menu is about one folder and reads wrongly in the plural.
`moveFolderId` became `moveFolderIds`. Destinations exclude every picked
folder and everything under any of them; the moves run one after another,
because each cycle check reads the tree the one before it changed.

**A wrong string caught before it shipped:** the items confirmation
("Delete {count} items?" / "Delete for good") was the nearest one to hand
and would have promised that deleting a folder destroys files. Deleting a
folder destroys nothing -- `folder.deleteFolderBody` is the one that says
so.

### Comic mode as one strip

A vertical FlatList of variable-height cells, behind its own preference
(`vp.comicStrip`) and only offered while comic mode is on.

Two problems, one answer each:

- **A page needs a height before its file is open.** `Image.getSize` reads
  the header, not the pixels, for a window of six pages either side of where
  the reader is; `onLoad` is the second chance for a file getSize cannot
  open. Until then a page is assumed to be the shape of the screen, which is
  what it fills in the pager.
- **Heights that arrive late must not move what is on screen.**
  `maintainVisibleContentPosition`, which Android supports natively here
  (`MaintainVisibleScrollPositionHelper.kt` is in the RN 0.89 tree).
  `minIndexForVisible: 0`, not the 1 chat screens use: there the first row
  is a spinner, here the topmost page is the thing being read.

The reader is held back until the folder has been read, because it is told
where to open once and that answer is 0 until the photos are in hand.
Thumbnail taps drive it through a `jumpTo` prop rather than a ref.

**No pinch or double-tap zoom in strip mode.** A pan inside a scrolling list
is the part most likely to misbehave and there is no way to try it here. A
full-width page is already larger than the fit-to-screen page the pager
gives, so it is the smaller loss of the two.

**Not checked:** any of it on the phone.

### What the reference recording showed (2026-12-21)

A 7.9s screen recording of another manga reader, sent to pin down what
"continuous scroll" meant. Neither ffmpeg on this machine decodes H.264, so
it was served from a one-off local server (with Range support, or Chrome
cannot seek) and stepped through in the browser pane.

What it does, and whether the reader here matches:

| In the recording | Here |
| --- | --- |
| Pages stacked edge to edge, no gap | yes -- cells have no margin |
| Full-bleed width, page taller than the screen | yes |
| Free scroll, no snapping to a page | yes |
| Page counter follows the scroll live | **was on a 400ms timer; now reported from the viewability callback** |

The timer was there to avoid setState inside a scroll event, which
`onViewableItemsChanged` is not: it fires when a page crosses the top of
the window, a few times a second at most. FlatList will not take a new
callback after the first render, so the live one is held in a ref and the
stable callback forwards to it.

The strip is now **on by default** while comic mode is on. Comic mode is
already the user saying these are pages of one thing, and a strip is how
pages of one thing are read; turning a page at a time is the choice worth
making deliberately.

### Two faults in the strip reader, from a screenshot (2026-12-21)

**The top bar had moved to the bottom.** The pager is
`position: absolute` filling the screen, so the bars are laid out over
nothing and land where they belong. The reader positioned itself --
`flex: 1` -- so it took the space and pushed the bars down the screen. The
positioning belongs to the screen that owns the layout, so it is a `style`
prop now and the screen passes the same `styles.pager`.

**A jump went black for seconds.** Two causes:

- `scrollToIndex` was `animated: true`. Across hundreds of pages that
  makes the list render every page on the way. A thumbnail tap is a jump.
- There is nothing to show while a page decodes. Photos have no stored
  thumbnail -- `fillThumbnails` is `ensureVideoFacts`, videos only -- so
  there is no smaller image to put up first. Each cell now sits on
  `surfaceRaised` with a spinner until its page draws, and the jump also
  moves the measuring window at once so the heights are in hand on arrival.

`fadeDuration={0}`, because Android fades a decoded image in over 300ms.

The spinner is gated on a `loaded` map rather than on the heights: getSize
reads a page's shape from its header long before the view has the pixels,
so a measured page is not one you can see. Ungated, twenty spinners would
have gone on animating behind loaded pages, invalidating a view a frame
each during the one thing this screen has to do smoothly.

**Still true:** most of the remaining wait is decoding a ~1 MP webp, and a
debug build is where that is slowest.

### Measuring the pages when the folder is opened (2026-12-21)

Asked for as "can it start rendering when I open the folder". It cannot
start *decoding* there: `Image.prefetch` on Android is
`prefetchToDiskCache` (`ImageLoaderModule.kt`), which for a `file://`
uri is a no-op -- the file is already on disk and nothing is decoded.
Warming the bitmap cache would need a native call to
`prefetchToBitmapCache`, whose key includes the resize options the view
asks for, so a prefetch that does not match the view may not be reused at
all.

What *can* start there is the measuring, which turns out to be the half
that was hurting. Migration 6 adds `width` and `height` to assets;
`fillDimensions(folderId)` fills them with `Image.getSize` (header, not
pixels) eight at a time, after the grid is up, alongside
`fillThumbnails`. Thumbnails go first: they change what is on the screen
in front of the user, where the sizes change what happens next.

With every height known before the reader opens, it supplies
`getItemLayout` -- so a jump goes straight to page 400 instead of
rendering 399 pages on the way, and nothing is corrected after the fact.
All or nothing: one unmeasured page and every offset below it is wrong, so
`allKnown` gates it and the dynamic path stays for folders mid-measure.

The offsets are a prefix sum built once in a `useMemo`. Adding up inside
`getItemLayout` would have made each answer cost more the further down
the folder it was, turning the cheapest lookup on the screen into the
slowest thing on it.

Checked the migration from a populated v5 and on a fresh install.

**Still not fixed:** decoding the page itself. That is the remaining wait,
and a debug build is its worst case.

### Where a folder is, and walking the move sheet (2026-12-21)

**"Where this folder is"** had to start by saying what a folder is not. A
folder here is a row in the database, not a directory: every file the app
holds sits flat in one directory, `${DocumentDirectoryPath}/media`,
whatever folder it is filed under, and moving a file between folders
changes a column and touches nothing on disk. The card gives the library
path, that directory, and the fact that app-private storage is not
reachable from a file manager -- "export to gallery" is the way out. Same
shape as the player's "where this file is".

**The move sheet walks one level at a time.** Every folder at once, by full
path, put kakao and its eleven children on the screen as twelve rows of
nearly the same words. A row with folders inside it opens; one with none is
the destination; the folder being stood in is chosen from the row at the
top of its level. Search still matches full paths across the whole tree and
its results are picked directly, so a known name stays one word away. A new
folder is made inside the level being stood in, since walking into kakao
and then making a folder means making one in kakao.

**A real bug this turned up:** `fromFolderId` was being filtered out of
the list entirely. Flat, that only cost one row. One level at a time, it
would have taken every folder inside it off the screen as well -- items
already in kakao could never have been filed into any of kakao's
subfolders. It stays in the tree now and is only barred from being chosen.

Walked the levels on a kakao-shaped tree, including that case.

**最上层** is the answer to "where does this folder sit": it only appears
when a folder is being moved, and means taking it out of its parent to the
top of the library.
