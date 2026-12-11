# Changelog

What changed in each version, for the people using the extension. Each section is drafted with
`git cliff` and then written up by hand; see [RELEASING.md](RELEASING.md). The release workflow
publishes the section matching the tag as the GitHub release notes, so headings must stay
`## X.Y.Z - YYYY-MM-DD`.

## 1.2.0 - 2026-12-11

### Added

- Reels get a pink story button below Share, to add the reel on screen to your story. Reels opened from messages do
  not say which reel they are, so they have no button.
- The story camera starts on a phone's back camera, with a button to switch between cameras. Only the front camera
  and webcams are mirrored.
- Stories can have more than one block of text: the plus beside the text box adds one, and dragging a block selects
  and moves it.

### Fixed

- Close friends stories went to the main story after another change to Instagram's story composer. They go to close
  friends only again, and if IG Plus ever misses a close friends share, a notice says so.
- Sharing a post from the feed stopped with "could not find Instagram's Story option".
- Sharing a reel failed on Firefox for Android with "VideoSourceDurationCheckException", and then posted without its
  picture. Reels now post with their video and sound.

## 1.1.1 - 2026-11-22

### Fixed

- Close friends stories went to everyone, and to Facebook, after a change to Instagram's story composer. They go to
  close friends only again.
- A story discarded with close friends on no longer makes the next story picked through Instagram's own composer
  close friends too.

## 1.1.0 - 2026-11-15

### Added

- Mention people in story text: typing `@` suggests accounts, and each `@username` is underlined and tagged when the
  story is shared, so it can be tapped and the account is notified. "Done" checks that every name is an account first.

## 1.0.7 - 2026-11-11

### Changed

- IG Plus is now on [addons.mozilla.org](https://addons.mozilla.org/firefox/addon/ig-plus/). Firefox and Firefox for
  Android installs and updates come from there.

## 1.0.4 - 2026-11-11

### Changed

- Firefox installs now get their updates from addons.mozilla.org instead of GitHub, ready for IG Plus's listing
  there.

## 1.0.3 - 2026-11-09

### Changed

- Firefox for Android no longer shows the Google Photos button, which could not sign in there. Use "Choose
  file" to pick a photo from the phone instead.

## 1.0.2 - 2026-11-09

### Added

- Share photo and video posts, including reels, to a story with the "Add to story" button beside Save
  in the home feed, or from a post's link with "Share post". The story links to the post. Videos
  play in the story with sound, for up to 60 seconds.
- Keep a story off Facebook with the new "Facebook" setting. Video stories always skip Facebook.
- Text starts as white on black, in joined boxes like Instagram's own.
- The editor dims the edges that phones taller than 9:16 cut off.
- The settings popup shows the version.
- Firefox installs update themselves from now on. Install this version by hand once.
- The Chrome download keeps one extension ID, so unzipping a new version over the old folder keeps
  your settings and Google Photos sign-in.

## 1.0.0 - 2026-11-04

The first release, signed for Firefox and Firefox for Android.

### Added

- Post stories from desktop through a phone window, starting from the webcam, a file, Google
  Photos, or a solid or gradient background.
- An editor for stories with zoom, text, and drawing.
- Share a story to close friends only.
- Hide home feed posts and Reels.
