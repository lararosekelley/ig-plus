// Every piece of text IG Plus shows people, in one place for editing. It loads
// before camera.js in Instagram's page, and in the settings popup. A word in
// braces, such as {reason}, is filled in when the text is shown.
(() => {
  const freeze = (object) => {
    for (const value of Object.values(object)) {
      if (typeof value === "object") {
        freeze(value);
      }
    }
    return Object.freeze(object);
  };

  window.IG_PLUS_STRINGS = freeze({
    popup: {
      title: "IG Plus",
      hideFeed: "Hide home feed posts",
      hideReels: "Hide Reels",
      openPhoneWindow: "Open phone window",
      phoneWindowFailed: "Could not open the phone window: {reason}",
    },

    buttons: {
      addToStory: "Add to story",
      cancel: "Cancel",
      back: "Back",
      retake: "Retake",
      done: "Done",
      discard: "Discard",
      confirmDiscard: "Confirm discard",
      takePhoto: "Take photo",
      chooseFile: "Choose file",
      googlePhotos: "Google Photos",
      sharePost: "Share post",
      openLink: "Open",
      colors: "Colors",
      // Toggles between fitting the camera's frame whole and filling the story.
      crop: "Crop",
      whole: "Whole",
      photo: "Photo",
      post: "Post",
      text: "Text",
      brush: "Brush",
      undo: "Undo",
      clear: "Clear",
      textStyle: "Style",
      newText: "New text",
    },

    labels: {
      zoom: "Zoom",
      brushSize: "Size",
      textSize: "Text",
      closeFriends: "Close friends",
      facebook: "Facebook",
      previousColors: "Previous colors",
      moreColors: "More colors",
      switchCamera: "Switch camera",
    },

    fonts: {
      classic: "Classic",
      elegant: "Elegant",
      script: "Script",
    },

    placeholders: {
      text: "Add text, then drag on the image to place it",
      postLink: "Link to a post or reel",
    },

    descriptions: {
      facebookVideo:
        "Facebook upload not currently supported for video stories.",
    },

    // Progress shown under the camera and the editor.
    messages: {
      startingCamera: "Starting camera...",
      openingComposer: "Opening Instagram's story composer...",
      loadingPost: "Loading the post...",
      pickGooglePhoto: "Pick a photo in the Google Photos window",
      lookingUpMentions: "Looking up the people you mentioned...",
      videoWillRecord:
        'Clicking "Done" will record the video ({seconds} seconds) for upload.',
      downloadingVideo: "Downloading the video...",
      recordingVideo: "Recording ({seconds} of {total} seconds)",
      uploadingVideo: "Uploading the video...",
    },

    // How a share went, shown once the story is handed to Instagram.
    notices: {
      shared: "Shared to your story.",
      closeFriends: "Shared to close friends.",
      public:
        "Instagram did not apply close friends, so this story went to everyone.",
      unknown:
        "Instagram did not confirm close friends. Check the story's ring before anyone sees it.",
      blocked: "Not shared: close friends could not be applied.",
      blockedFacebook:
        "Not shared: sharing to Facebook could not be turned off.",
      untagged: "Shared, but the people you mentioned could not be tagged.",
      unseen:
        "IG Plus did not see this story being shared. If it was, close friends was not applied, so check the story's ring before anyone sees it.",
      unseenFacebook:
        "IG Plus did not see this story being shared. If it was, it may also have gone to Facebook.",
      withReason: "{notice} Instagram said: {reason}",
    },

    errors: {
      // The first part of a failure, followed by one of the reasons below.
      couldNotPost: "Could not post: {reason}",
      couldNotMakeStory: "Could not make the story: {reason}",
      couldNotOpenFile: "Could not open {name}: {reason}",
      couldNotLoadPost: "Could not load the post: {reason}",
      googlePhotosFailed: "Google Photos failed: {reason}",
      cameraUnavailable: "Camera unavailable: {reason}",

      notPostLink: "That does not look like a link to a post or reel.",
      reelUnknown:
        "Could not tell which reel this is. Scroll away and back, then try again.",
      fileNotTaken:
        "Instagram's web composer does not take {type} for stories. It takes: {accepted}",
      notAccount:
        "{names} is not an Instagram account. Fix the name, or remove the @ to keep it as plain text.",
      notAccounts:
        "{names} are not Instagram accounts. Fix the name, or remove the @ to keep it as plain text.",

      // Reasons.
      composerDidNotOpen: "Instagram's story composer did not open",
      noPlusButton: "could not find Instagram's plus button",
      noStoryOption: "could not find Instagram's Story option",
      instagramAnswered: "Instagram answered {status}",
      instagramAnsweredWith: "Instagram answered {status}: {detail}",
      uploadFailed: "the upload failed: {reason}",
      shareFailed: "the share failed: {reason}",
      notLoaded: "Instagram has not finished loading",
      searchUnreadable: "Instagram's search answered oddly",
      accountLookupFailed: "the account lookup failed: {reason}",
      videoNotProcessed: "Instagram did not finish processing the video",
      postMissing: "Instagram did not return the post",
      videoNotDownloaded: "the video did not download: {reason}",
      videoWouldNotPlay: "the video would not play",

      // Google Photos, by the code background.js reports.
      photos: {
        "not-set-up": "Google Photos is not set up for this browser yet",
        "no-sign-in": "This browser cannot sign in to Google Photos",
        "no-token": "Google sign-in returned no token",
        "sign-in-refused": "Google sign-in was refused: {detail}",
        "request-failed": "Google Photos answered {detail}",
      },
    },
  });
})();
