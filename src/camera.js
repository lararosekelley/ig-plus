// Runs in the page's main world so it can intercept Instagram's file inputs.
(() => {
  // mobile.js marks phone tabs before this runs.
  if (!document.documentElement.dataset.igPlusPhone) {
    return;
  }

  // strings.js loads first and holds all the text people see.
  const TEXT = window.IG_PLUS_STRINGS;

  // Fills in the {words} of a text from strings.js.
  function fill(text, values) {
    return text.replace(/\{(\w+)\}/g, (_, name) => values[name]);
  }

  const nativeClick = HTMLInputElement.prototype.click;
  const nativeShowPicker = HTMLInputElement.prototype.showPicker;
  let bypass = false;

  // Posts and stories open the same kind of file input, so only take over when
  // the click that led to it was on something about stories, such as the
  // Story menu item or the story bubble.
  const STORY_CLICK_WINDOW = 3000;
  let lastStoryClick = 0;

  const CONTROL =
    'a, button, label, [role="button"], [role="menuitem"], [role="link"]';

  // Looks only up to the clicked control, since a menu around it may list
  // both Post and Story.
  function mentionsStory(event) {
    for (const node of event.composedPath()) {
      if (!(node instanceof Element)) {
        return false;
      }
      const text = node.textContent.length <= 40 ? node.textContent : "";
      if (
        /\bstor(y|ies)\b/i.test(
          `${node.getAttribute("aria-label") ?? ""} ${text}`,
        )
      ) {
        return true;
      }
      if (node.matches(CONTROL)) {
        return false;
      }
    }
    return false;
  }

  // Set while IG Plus opens Instagram's story composer itself, for a story
  // already made from the feed: the composer's file input goes to it instead
  // of the camera.
  let inputWaiter = null;
  function claimInput(element) {
    if (
      !inputWaiter ||
      !(element instanceof HTMLInputElement) ||
      element.type !== "file"
    ) {
      return false;
    }
    inputWaiter(element);
    return true;
  }

  function wantsCamera(element) {
    return (
      !bypass &&
      element instanceof HTMLInputElement &&
      element.type === "file" &&
      (!element.accept || element.accept.includes("image")) &&
      Date.now() - lastStoryClick < STORY_CLICK_WINDOW
    );
  }

  function openPicker(input) {
    bypass = true;
    try {
      nativeClick.call(input);
    } finally {
      bypass = false;
    }
  }

  // Clicks on connected inputs reach the listener below; detached inputs
  // never dispatch to the window, so catch them here.
  HTMLInputElement.prototype.click = function () {
    if (claimInput(this)) {
      return;
    }
    if (wantsCamera(this) && !this.isConnected) {
      showCamera(this);
      return;
    }
    return nativeClick.call(this);
  };

  HTMLInputElement.prototype.showPicker = function () {
    if (claimInput(this)) {
      return;
    }
    if (wantsCamera(this)) {
      showCamera(this);
      return;
    }
    return nativeShowPicker.call(this);
  };

  window.addEventListener(
    "click",
    (event) => {
      if (mentionsStory(event)) {
        lastStoryClick = Date.now();
      }
      if (claimInput(event.target)) {
        event.preventDefault();
        return;
      }
      if (wantsCamera(event.target)) {
        event.preventDefault();
        showCamera(event.target);
      }
    },
    true,
  );

  // The last post or reel this tab showed, offered when sharing a post. Paths
  // look like /p/CODE/, /reel/CODE/, or /username/p/CODE/, while a reel's
  // sound has a page at /reels/audio/ID/.
  const POST_PATH = /^\/(?:[\w.]+\/)?(?:p|reels?|tv)\/(?!audio\/)([\w-]+)/;
  function rememberPost(url) {
    const shortcode = new URL(url, location.href).pathname.match(
      POST_PATH,
    )?.[1];
    if (shortcode) {
      sessionStorage.setItem("ig-plus:post", shortcode);
    }
  }
  rememberPost(location.href);
  navigation.addEventListener("navigate", (event) =>
    rememberPost(event.destination.url),
  );

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // Opens Instagram's story composer the way a person would, through New post
  // and then Story, and resolves to the file input it opens.
  function requestStoryInput() {
    return new Promise((resolve, reject) => {
      const fail = (error) => {
        clearTimeout(timeout);
        inputWaiter = null;
        reject(error);
      };
      const timeout = setTimeout(
        () => fail(new Error(TEXT.errors.composerDidNotOpen)),
        8000,
      );
      inputWaiter = (input) => {
        clearTimeout(timeout);
        inputWaiter = null;
        resolve(input);
      };
      openStoryMenu().catch(fail);
    });
  }

  // Polls for an element, since Instagram renders menus and headers late.
  async function find(lookup, tries = 20) {
    for (let attempt = 0; attempt < tries; attempt++) {
      const found = lookup();
      if (found) {
        return found;
      }
      await wait(100);
    }
    return null;
  }

  async function openStoryMenu() {
    // The phone layout's plus is a bare icon in a plain element, so fall back
    // to clicking the icon itself.
    const newPostButton = () => {
      const plus = document.querySelector(
        'svg[aria-label="New post"], svg[aria-label="Create"], svg[aria-label="Plus icon"]',
      );
      return plus?.closest(CONTROL) ?? plus;
    };
    // The phone layout has the plus only in the home feed's header, which
    // goes away while scrolling down.
    if (!newPostButton()) {
      const home = document
        .querySelector('svg[aria-label="Home"]')
        ?.closest("a");
      if (location.pathname !== "/" && home) {
        home.click();
      } else {
        window.scrollTo(0, 0);
      }
    }
    const newPost = await find(newPostButton, 50);
    if (!newPost) {
      console.warn(
        "IG Plus looked for the plus button among:",
        [...document.querySelectorAll("svg[aria-label]")].map((svg) =>
          svg.getAttribute("aria-label"),
        ),
      );
      throw new Error(TEXT.errors.noPlusButton);
    }
    newPost.dispatchEvent(
      new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        view: window,
      }),
    );
    // The phone layout's plus may open the story picker straight away, which
    // settles the wait for the input; otherwise it opens a menu with Story.
    const story = await find(
      () =>
        !inputWaiter ||
        // innerText leaves out the hidden title of the option's icon, which
        // also says "Story".
        [...document.querySelectorAll(CONTROL)].find((control) =>
          /^\s*story\s*$/i.test(control.innerText),
        ),
      30,
    );
    if (story === true) {
      return;
    }
    if (!story) {
      throw new Error(TEXT.errors.noStoryOption);
    }
    story.click();
  }

  // Puts "Add to story" just left of the Save button of each post in the
  // feed, which sits at the right end of the post's actions.
  function addStoryButtons() {
    for (const save of document.querySelectorAll(
      'article svg[aria-label="Save"], article svg[aria-label="Remove"]',
    )) {
      const article = save.closest("article");
      const control = save.closest(CONTROL);
      const share = article.querySelector('svg[aria-label="Share"]');
      if (!control || !share || article.querySelector("[data-ig-plus-story]")) {
        continue;
      }
      // The part of the action row that holds Save, which Instagram pushes to
      // the right; the button goes in it, laid out in a row.
      let group = control;
      while (!group.parentElement.contains(share)) {
        group = group.parentElement;
      }
      const shortcode = [...article.querySelectorAll("a[href]")]
        .map((link) => new URL(link.href).pathname.match(POST_PATH)?.[1])
        .find(Boolean);
      if (!shortcode) {
        continue;
      }
      loadFont();
      const host = element("span");
      host.dataset.igPlusStory = "";
      host.style.cssText =
        "display: inline-flex; align-items: center; margin-right: 12px; position: relative; top: -3px;";
      Object.assign(group.style, { display: "flex", alignItems: "center" });
      const root = host.attachShadow({ mode: "closed" });
      root.adoptedStyleSheets = [styles];
      const button = element("button", {
        className: "primary story-button",
        textContent: TEXT.buttons.addToStory,
      });
      button.onclick = (event) => {
        event.preventDefault();
        event.stopPropagation();
        showCamera(null, shortcode);
      };
      root.append(button);
      group.prepend(host);
    }
  }

  // Reels show no link to themselves, and the Reels tab puts a reel's code
  // in the address a moment after the reel scrolls into view. So each reel's
  // actions are paired with the code that arrives while they are on screen.
  const reelCodes = new WeakMap();
  const reelActions = new Set();
  let reelCodeArrived = () => {};

  const addressShortcode = (url = location.href) =>
    new URL(url).pathname.match(POST_PATH)?.[1];

  // The reel nearest the middle of the screen, while one is in view.
  function actionsOnScreen() {
    let nearest = null;
    let distance = Infinity;
    for (const actions of reelActions) {
      if (!actions.isConnected) {
        reelActions.delete(actions);
        continue;
      }
      const { top, bottom } = actions.getBoundingClientRect();
      const offset = Math.abs((top + bottom) / 2 - innerHeight / 2);
      if (bottom > 0 && top < innerHeight && offset < distance) {
        nearest = actions;
        distance = offset;
      }
    }
    return nearest;
  }

  // The code in the address, waiting to be paired with its reel. The address
  // changes while the reel is still scrolling into place, so pairing waits
  // until the reel on screen has stopped moving, for up to 10 seconds.
  let waitingCode = null;
  let settling;
  function pairWhenSettled(shortcode) {
    waitingCode = shortcode ?? null;
    clearInterval(settling);
    let last;
    let lastTop;
    let tries = 0;
    settling = setInterval(() => {
      const actions = actionsOnScreen();
      const top = actions?.getBoundingClientRect().top;
      if (!waitingCode || ++tries > 100) {
        clearInterval(settling);
      } else if (actions && actions === last && top === lastTop) {
        reelCodes.set(actions, waitingCode);
        waitingCode = null;
        clearInterval(settling);
        reelCodeArrived();
      }
      last = actions;
      lastTop = top;
    }, 100);
  }
  pairWhenSettled(addressShortcode());
  navigation.addEventListener("navigate", (event) =>
    pairWhenSettled(addressShortcode(event.destination.url)),
  );

  // Resolves to the reel's code, waiting briefly for the address to catch up
  // when the reel has only just come into view.
  async function reelShortcode(actions) {
    const deadline = Date.now() + 3000;
    while (!reelCodes.has(actions) && Date.now() < deadline) {
      await new Promise((resolve) => {
        reelCodeArrived = resolve;
        setTimeout(resolve, 250);
      });
    }
    return reelCodes.get(actions) ?? null;
  }

  // Puts a story icon in each reel's column of actions, after Share. Posts in
  // the feed sit in articles and get "Add to story" instead. Runs on every
  // change to the page, so it does little outside reels.
  function addReelButtons() {
    if (!addressShortcode()) {
      return;
    }
    for (const share of document.querySelectorAll('svg[aria-label="Share"]')) {
      if (share.closest("article, [data-ig-plus-reel]")) {
        continue;
      }
      let item = share.closest(CONTROL) ?? share;
      while (
        item.parentElement &&
        !item.parentElement.querySelector(
          'svg[aria-label="Like"], svg[aria-label="Unlike"]',
        )
      ) {
        item = item.parentElement;
      }
      const actions = item.parentElement;
      if (!actions || getComputedStyle(actions).flexDirection !== "column") {
        continue;
      }
      actions.dataset.igPlusReel = "";
      reelActions.add(actions);
      loadFont();
      const host = element("span");
      host.dataset.igPlusStory = "";
      host.style.cssText =
        "display: flex; justify-content: center; margin-bottom: 14px;";
      const root = host.attachShadow({ mode: "closed" });
      root.adoptedStyleSheets = [styles];
      const button = element("button", {
        className: "primary icon-button",
        ariaLabel: TEXT.buttons.addToStory,
        title: TEXT.buttons.addToStory,
      });
      button.append(icon("plus"));
      button.onclick = async (event) => {
        event.preventDefault();
        event.stopPropagation();
        button.disabled = true;
        const shortcode = await reelShortcode(actions);
        button.disabled = false;
        if (shortcode) {
          showCamera(null, shortcode);
        } else {
          showNotice(TEXT.errors.reelUnknown, false);
        }
      };
      root.append(button);
      item.after(host);
    }
  }

  // Webcams are landscape, and Instagram crops anything that is not 9:16.
  const STORY = { width: 1080, height: 1920 };

  const TEXT_STYLES = [
    { fill: "#fff", box: "#000" },
    { fill: "#000", box: "#fff" },
    { fill: "#fff", shadow: true },
    { fill: "#000" },
  ];

  // One color is a solid fill; more make a diagonal gradient.
  const BACKGROUNDS = [
    ["#000000"],
    ["#ffffff"],
    ["#e1306c"],
    ["#405de6"],
    ["#fcaf45"],
    ["#2e8b57"],
    ["#833ab4", "#fd1d1d", "#fcb045"],
    ["#405de6", "#c13584"],
    ["#ff9a9e", "#fecfef"],
    ["#0f2027", "#2c5364"],
    ["#f7971e", "#ffd200"],
    ["#00c6ff", "#0072ff"],
  ];

  const BRUSH_COLORS = [
    "#ffffff",
    "#000000",
    "#ff3b30",
    "#ff9500",
    "#ffcc00",
    "#34c759",
    "#0a84ff",
    "#af52de",
    "#f08fb8",
  ];

  // Instagram's own fonts are not reachable from the page, so these use fonts
  // installed locally, falling back to generic families elsewhere.
  const FONTS = [
    {
      name: TEXT.fonts.classic,
      font: (size) => `500 ${size}px system-ui, sans-serif`,
    },
    {
      name: TEXT.fonts.elegant,
      font: (size) => `italic ${size}px P052, Palatino, serif`,
    },
    { name: TEXT.fonts.script, font: (size) => `${size}px Z003, cursive` },
  ];

  // Constructed stylesheets and DOM APIs avoid Instagram's CSP and Trusted
  // Types restrictions on inline styles and HTML strings.
  const styles = new CSSStyleSheet();
  styles.replaceSync(`
    /* Callie and Callie Light, from Callie's theme files. */
    :host {
      --background: #fbf5f8;
      --surface: #fffafc;
      --surface-alt: #f3e7ee;
      --border: #e0ccd7;
      --text: #2b1a26;
      --text-muted: #6b5562;
      --accent: #c2407a;
      --accent-text: #fffafc;
      --edge: #dcc8d3;
      --accent-edge: #8e2c5a;
      --danger: #c93c45;
      --danger-edge: #902b31;
      --danger-text: #fbf5f8;
      --done: #3f7b4a;
      --shadow: rgba(92, 42, 71, 0.18);
      --font: Nunito, system-ui, sans-serif;
      /* Quick, with a little overshoot when something arrives. */
      --bounce: cubic-bezier(0.34, 1.4, 0.64, 1);
    }
    @media (prefers-color-scheme: dark) {
      :host {
        --background: #1c1220;
        --surface: #261a2a;
        --surface-alt: #33243a;
        --border: #3d2c42;
        --text: #f6eef5;
        --text-muted: #c9b7c6;
        --accent: #f08fb8;
        --accent-text: #2e0f20;
        --edge: #140c17;
        --accent-edge: #a64b7a;
        --danger: #e66e6d;
        --danger-edge: #a44f4e;
        --danger-text: #1c1220;
        --done: #9dcca3;
        --shadow: rgba(0, 0, 0, 0.5);
      }
    }
    [hidden] {
      display: none !important;
    }
    .overlay {
      position: fixed;
      inset: 0;
      z-index: 2147483647;
      display: flex;
      flex-direction: column;
      background: var(--background);
      color: var(--text);
      font: 13px/1.4 var(--font);
      animation: arrive 200ms var(--bounce);
    }
    @keyframes arrive {
      from {
        opacity: 0;
        transform: scale(0.96);
      }
    }
    .stage {
      position: relative;
      flex: 1;
      min-height: 0;
      margin: 12px 12px 0;
      overflow: hidden;
      border-radius: 14px;
      background: #000;
      container-type: size;
    }
    /* Phones taller than 9:16 fill the screen with a story, cutting about 9%
       from each side. */
    .guide {
      position: absolute;
      inset: 0;
      width: min(100cqw, 100cqh * 9 / 16);
      height: min(100cqh, 100cqw * 16 / 9);
      margin: auto;
      pointer-events: none;
    }
    .guide::before,
    .guide::after {
      content: "";
      position: absolute;
      top: 0;
      bottom: 0;
      width: 9%;
      background: rgb(0 0 0 / 0.35);
    }
    .guide::before {
      left: 0;
      border-right: 1px dashed rgb(255 255 255 / 0.6);
    }
    .guide::after {
      right: 0;
      border-left: 1px dashed rgb(255 255 255 / 0.6);
    }
    canvas[hidden] ~ .guide {
      display: none;
    }
    video,
    canvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: contain;
    }
    .mirrored video {
      transform: scaleX(-1);
    }
    canvas {
      touch-action: none;
    }
    .backdrop {
      object-fit: cover;
      filter: blur(30px) brightness(0.7);
      transform: scale(1.1);
    }
    .mirrored .backdrop {
      transform: scaleX(-1) scale(1.1);
    }
    .switch-camera {
      position: absolute;
      top: 10px;
      right: 10px;
      display: grid;
      place-items: center;
      width: 40px;
      height: 40px;
      padding: 0;
      border-radius: 50%;
      background: rgba(0, 0, 0, 0.45);
      box-shadow: none;
      color: #fff;
    }
    .switch-camera svg {
      width: 22px;
      height: 22px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.5;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .fill .backdrop {
      display: none;
    }
    .fill .main {
      object-fit: cover;
    }
    .message {
      padding: 8px 16px 0;
      color: var(--text-muted);
      font-weight: 600;
      text-align: center;
    }
    .link {
      padding: 12px 16px 0;
    }
    .story-button {
      padding: 4px 12px;
      font-size: 13px;
      white-space: nowrap;
    }
    .icon-button {
      flex: none;
      display: grid;
      place-items: center;
      width: 30px;
      height: 30px;
      padding: 0;
      border-radius: 50%;
    }
    .icon-button svg {
      width: 16px;
      height: 16px;
      fill: none;
      stroke: currentColor;
      stroke-width: 2.4;
      stroke-linecap: round;
    }
    .source {
      position: fixed;
      width: 1px;
      height: 1px;
      opacity: 0;
      pointer-events: none;
    }
    .controls {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 12px 16px 0;
    }
    .row {
      display: flex;
      gap: 8px;
      align-items: center;
      color: var(--text-muted);
      font-weight: 700;
    }
    input[type="range"] {
      flex: 1;
      accent-color: var(--accent);
    }
    textarea,
    input[type="text"] {
      padding: 8px 12px;
      border: 1px solid var(--border);
      border-radius: 11px;
      background: var(--surface);
      color: inherit;
      font: inherit;
      font-size: 14px;
      resize: none;
    }
    input[type="text"] {
      flex: 1;
      min-width: 0;
    }
    .mention-field {
      position: relative;
      display: flex;
      flex: 1;
      flex-direction: column;
      min-width: 0;
    }
    /* Opens upward over the image, so it never pushes the controls away. */
    .suggestions {
      position: absolute;
      right: 0;
      bottom: calc(100% + 4px);
      left: 0;
      z-index: 1;
      box-shadow: 0 4px 16px rgb(0 0 0 / 0.25);
      display: flex;
      flex-direction: column;
      gap: 2px;
      max-height: 168px;
      overflow-y: auto;
      padding: 4px;
      border: 1px solid var(--border);
      border-radius: 11px;
      background: var(--surface);
    }
    .suggestions button {
      display: flex;
      gap: 8px;
      align-items: center;
      padding: 4px 8px;
      background: transparent;
      box-shadow: none;
      color: inherit;
      font-weight: 600;
      text-align: left;
    }
    .suggestions button.selected {
      background: var(--accent);
      color: var(--accent-text);
    }
    .suggestions img {
      flex: none;
      width: 24px;
      height: 24px;
      border-radius: 50%;
    }
    .suggestions span {
      overflow: hidden;
      opacity: 0.7;
      font-weight: 400;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    textarea::placeholder,
    input[type="text"]::placeholder {
      color: var(--text-muted);
    }
    :focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }
    .picker {
      display: flex;
      gap: 4px;
      align-items: center;
      padding: 12px 8px 4px;
    }
    .swatches {
      display: flex;
      flex: 1;
      gap: 12px;
      overflow-x: auto;
      scrollbar-width: none;
      /* Room for the selected swatch's outline. */
      padding: 4px;
    }
    .arrow {
      flex: none;
      display: grid;
      place-items: center;
      width: 32px;
      height: 32px;
      padding: 0;
      background: transparent;
      box-shadow: none;
      color: var(--text-muted);
    }
    .arrow:disabled {
      opacity: 0.3;
    }
    .arrow svg {
      width: 18px;
      height: 18px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.8;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .swatch {
      flex: none;
      width: 36px;
      height: 36px;
      padding: 0;
      border: 2px solid var(--border);
      border-radius: 50%;
      box-shadow: none;
    }
    .swatch.small {
      width: 28px;
      height: 28px;
    }
    .swatch.selected {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }
    /* Like Callie's view switcher: plain until chosen, then a pink sticker. */
    .tools button {
      background: transparent;
      box-shadow: none;
      color: var(--text-muted);
    }
    .tools button[aria-pressed="true"] {
      background: var(--accent);
      box-shadow: 0 3px 0 var(--accent-edge);
      color: var(--accent-text);
      font-weight: 800;
    }
    .bar {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      justify-content: center;
      padding: 12px 16px 16px;
    }
    /* Pressable things are stickers, raised on an edge in a darker shade. */
    button {
      padding: 8px 14px;
      border: 0;
      border-radius: 11px;
      background: var(--surface-alt);
      box-shadow: 0 3px 0 var(--edge);
      color: var(--text);
      font: inherit;
      font-weight: 700;
      cursor: pointer;
      transition:
        transform 140ms,
        box-shadow 140ms;
    }
    button:active:not(:disabled) {
      transform: translateY(3px);
      box-shadow: 0 0 0 var(--edge);
    }
    button.primary {
      background: var(--accent);
      box-shadow: 0 3px 0 var(--accent-edge);
      color: var(--accent-text);
      font-weight: 800;
    }
    button:disabled {
      opacity: 0.5;
      cursor: default;
    }
    /* Like Callie's DangerButton: a red label, filled red while it waits for
       the click that confirms. */
    button.destructive {
      color: var(--danger);
    }
    button.destructive.armed {
      background: var(--danger);
      box-shadow: 0 3px 0 var(--danger-edge);
      color: var(--danger-text);
      font-weight: 800;
    }
    /* Like the git-stk tour's checkboxes: a ring that fills when checked. */
    .check {
      position: relative;
      display: inline-flex;
      gap: 8px;
      align-items: center;
      padding: 8px 4px;
      color: var(--text-muted);
      font-weight: 700;
      cursor: pointer;
    }
    .check input {
      position: absolute;
      opacity: 0;
      pointer-events: none;
    }
    .check .box {
      display: grid;
      place-items: center;
      width: 18px;
      height: 18px;
      border: 2px solid var(--text-muted);
      border-radius: 50%;
      box-sizing: border-box;
    }
    .check svg {
      width: 14px;
      height: 14px;
      fill: none;
      stroke: var(--background);
      stroke-width: 2.2;
      stroke-linecap: round;
      stroke-linejoin: round;
      visibility: hidden;
    }
    .check input:checked + .box {
      border-color: var(--done);
      background: var(--done);
    }
    .check input:checked + .box .icon-check {
      visibility: visible;
    }
    /* A grey cross marks a setting that does not apply. */
    .check:has(input:disabled) {
      cursor: default;
    }
    .check:has(input:disabled) > span:last-child {
      opacity: 0.4;
    }
    .check input:disabled + .box {
      border-color: transparent;
      background: var(--text-muted);
      opacity: 0.5;
    }
    .check input:disabled + .box .icon-cross {
      visibility: visible;
    }
    /* The check and the cross share the circle's one cell. */
    .check .box svg {
      grid-area: 1 / 1;
    }
    .check input:checked ~ span {
      color: var(--text);
    }
    .check input:focus-visible + .box {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }
    .floating {
      position: fixed;
      top: 12px;
      left: 12px;
      z-index: 2147483647;
      display: flex;
      gap: 8px;
      align-items: center;
      font: 13px/1.4 var(--font);
      animation: arrive 200ms var(--bounce);
    }
    .floating button {
      box-shadow:
        0 3px 0 var(--edge),
        0 14px 36px var(--shadow);
    }
    .badge {
      padding: 4px 10px;
      border-radius: 999px;
      background: var(--done);
      color: var(--background);
      font-weight: 800;
    }
    .notice {
      position: fixed;
      top: 12px;
      left: 50%;
      z-index: 2147483647;
      width: min(360px, calc(100vw - 24px));
      padding: 12px 16px;
      border: 1px solid var(--border);
      border-radius: 16px;
      background: var(--surface);
      box-shadow: 0 14px 36px var(--shadow);
      color: var(--text);
      font: 600 13px/1.4 var(--font);
      transform: translateX(-50%);
      cursor: pointer;
    }
    .notice.warning {
      border-color: var(--danger);
    }
    @media (prefers-reduced-motion: reduce) {
      .overlay,
      .floating {
        animation: none;
      }
      button {
        transition: none;
      }
    }
  `);

  function element(tag, properties = {}) {
    return Object.assign(document.createElement(tag), properties);
  }

  // Built as DOM rather than a CSS image, which Instagram's CSP could block.
  const ICONS = {
    left: "M10 3.5 5.5 8l4.5 4.5",
    right: "M6 3.5 10.5 8 6 12.5",
    check: "M4 8.5 6.8 11 12 5.5",
    cross: "M5.5 5.5l5 5m0-5-5 5",
    plus: "M8 3v10M3 8h10",
    switchCamera:
      "M2.8 7A5.3 5.3 0 0 1 12.6 5M13 2.5v2.8h-2.8M13.2 9a5.3 5.3 0 0 1-9.8 2M3 13.5v-2.8h2.8",
  };

  function icon(name) {
    const namespace = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(namespace, "svg");
    svg.setAttribute("viewBox", "0 0 16 16");
    svg.classList.add(`icon-${name}`);
    const path = document.createElementNS(namespace, "path");
    path.setAttribute("d", ICONS[name]);
    svg.append(path);
    return svg;
  }

  // Like Callie's DangerButton: the first click arms it, and a second within
  // a few seconds confirms.
  function confirmingButton(label, armedLabel, onConfirm) {
    const button = element("button", {
      className: "destructive",
      textContent: label,
    });
    let disarm;
    button.onclick = () => {
      if (button.classList.contains("armed")) {
        clearTimeout(disarm);
        onConfirm();
        return;
      }
      button.classList.add("armed");
      button.textContent = armedLabel;
      disarm = setTimeout(() => {
        button.classList.remove("armed");
        button.textContent = label;
      }, 4000);
    };
    return button;
  }

  function fitScale(image, fit) {
    return (fit === "cover" ? Math.max : Math.min)(
      STORY.width / image.width,
      STORY.height / image.height,
    );
  }

  function drawScaled(context, image, scale, x = 0, y = 0) {
    const width = image.width * scale;
    const height = image.height * scale;
    context.drawImage(
      image,
      (STORY.width - width) / 2 + x,
      (STORY.height - height) / 2 + y,
      width,
      height,
    );
  }

  // A blurred copy of the photo filling the frame, so any part of it the photo
  // does not cover still looks intentional. Made once per photo: Firefox blurs
  // canvases on the CPU, too slowly to repeat while dragging.
  function blurredBackdrop(image) {
    const canvas = element("canvas", STORY);
    const context = canvas.getContext("2d");
    context.filter = "blur(60px) brightness(0.7)";
    drawScaled(context, image, fitScale(image, "cover") * 1.1);
    return canvas;
  }

  function drawPhoto(context, { image, backdrop, zoom, x, y }) {
    context.drawImage(backdrop, 0, 0);
    drawScaled(context, image, fitScale(image, "contain") * zoom, x, y);
  }

  function captureFrame(video, mirrored) {
    const canvas = element("canvas", {
      width: video.videoWidth,
      height: video.videoHeight,
    });
    const context = canvas.getContext("2d");
    // Match the preview, which mirrors the front camera.
    if (mirrored) {
      context.translate(canvas.width, 0);
      context.scale(-1, 1);
    }
    context.drawImage(video, 0, 0);
    return canvas;
  }

  function cssBackground(colors) {
    return colors.length === 1
      ? colors[0]
      : `linear-gradient(135deg, ${colors.join(", ")})`;
  }

  function drawBackground(context, colors) {
    if (colors.length === 1) {
      context.fillStyle = colors[0];
    } else {
      const gradient = context.createLinearGradient(
        0,
        0,
        STORY.width,
        STORY.height,
      );
      colors.forEach((color, index) =>
        gradient.addColorStop(index / (colors.length - 1), color),
      );
      context.fillStyle = gradient;
    }
    context.fillRect(0, 0, STORY.width, STORY.height);
  }

  function wrapLines(context, value, maxWidth) {
    return value.split("\n").flatMap((paragraph) => {
      const lines = [];
      let line = "";
      for (const word of paragraph.split(" ")) {
        const candidate = line ? `${line} ${word}` : word;
        if (line && context.measureText(candidate).width > maxWidth) {
          lines.push(line);
          line = word;
        } else {
          line = candidate;
        }
      }
      return [...lines, line];
    });
  }

  // Like Instagram's text boxes: one box per line, joined where lines meet,
  // with rounded outer corners and curved fillets where widths step.
  function drawTextBoxes(context, { x, top, lineHeight, widths, radius }) {
    // Lines within a corner's width of each other share one width.
    for (let index = 1; index < widths.length; index++) {
      if (Math.abs(widths[index] - widths[index - 1]) < radius * 2) {
        widths[index] = widths[index - 1] = Math.max(
          widths[index],
          widths[index - 1],
        );
      }
    }
    const rounded = (index, neighbor) =>
      widths[neighbor] >= widths[index] ? 0 : radius;
    context.beginPath();
    widths.forEach((width, index) => {
      if (!width) {
        return;
      }
      const above = rounded(index, index - 1);
      const below = rounded(index, index + 1);
      context.roundRect(
        x - width / 2,
        top + index * lineHeight,
        width,
        lineHeight,
        [above, above, below, below],
      );
      // Curved fillets where this line meets the next at a different width.
      const next = widths[index + 1];
      if (next === undefined) {
        return;
      }
      const edge = index + 1;
      const y = top + edge * lineHeight;
      const [narrow, wide] = width < next ? [width, next] : [next, width];
      if (!narrow || wide - narrow < radius * 2) {
        return;
      }
      // Toward the narrow line: up when it is above, down when below.
      const toward = width < next ? -1 : 1;
      for (const side of [-1, 1]) {
        const corner = x + (side * narrow) / 2;
        context.moveTo(corner, y);
        context.lineTo(corner + side * radius, y);
        context.arc(
          corner + side * radius,
          y + toward * radius,
          radius,
          Math.atan2(-toward, 0),
          Math.atan2(0, -side),
          side * toward > 0,
        );
        context.closePath();
      }
    });
    context.fill();
  }

  // Sets the text's font on the context and returns its centered lines.
  function layoutText(context, { value, y, size, font }) {
    context.font = FONTS[font].font(size);
    const lineHeight = size * 1.3;
    const lines = wrapLines(context, value, STORY.width * 0.85);
    return { lines, lineHeight, top: y - (lineHeight * lines.length) / 2 };
  }

  function drawText(context, { value, x, y, size, style, font }) {
    if (!value.trim()) {
      return;
    }
    const { fill, box, shadow } = TEXT_STYLES[style];
    context.save();
    const { lines, lineHeight, top } = layoutText(context, {
      value,
      y,
      size,
      font,
    });
    context.textAlign = "center";
    context.textBaseline = "middle";
    if (box) {
      context.fillStyle = box;
      drawTextBoxes(context, {
        x,
        top,
        lineHeight,
        widths: lines.map((line) =>
          line ? context.measureText(line).width + size * 0.5 : 0,
        ),
        radius: size * 0.22,
      });
    }
    if (shadow) {
      context.shadowColor = "rgba(0, 0, 0, 0.6)";
      context.shadowBlur = size * 0.2;
    }
    context.fillStyle = fill;
    lines.forEach((line, index) => {
      const middle = top + (index + 0.5) * lineHeight;
      context.fillText(line, x, middle);
      // Like Instagram, mentions of real accounts are underlined.
      const left = x - context.measureText(line).width / 2;
      for (const { username, offset, width } of lineMentions(context, line)) {
        if (userIds.has(username)) {
          context.fillRect(
            left + offset,
            middle + size * 0.42,
            width,
            Math.max(2, size * 0.06),
          );
        }
      }
    });
    context.restore();
  }

  // Instagram usernames are up to 30 letters, digits, periods and
  // underscores. A trailing period ends the sentence, not the name.
  const MENTION = /(^|[^\w.@])@([\w.]{1,30})/g;
  const TYPED_MENTION = /(?:^|[^\w.@])@([\w.]{0,30})$/;

  // The mentions in one drawn line, with their offsets from its left edge.
  function lineMentions(context, line) {
    return [...line.matchAll(MENTION)].flatMap((match) => {
      const username = match[2].replace(/\.+$/, "");
      if (!username) {
        return [];
      }
      const start = match.index + match[1].length;
      return {
        username: username.toLowerCase(),
        offset: context.measureText(line.slice(0, start)).width,
        width: context.measureText(`@${username}`).width,
      };
    });
  }

  // The area a text block covers, with a margin for fingers, or null while
  // it is empty.
  function textBounds(context, text) {
    if (!text.value.trim()) {
      return null;
    }
    context.save();
    const { lines, lineHeight, top } = layoutText(context, text);
    const width = Math.max(
      ...lines.map((line) => context.measureText(line).width),
    );
    context.restore();
    const margin = text.size * 0.3;
    return {
      left: text.x - width / 2 - margin,
      right: text.x + width / 2 + margin,
      top: top - margin,
      bottom: top + lineHeight * lines.length + margin,
    };
  }

  // Where each mention in the text is drawn, as fractions of the story, for
  // Instagram's tap areas.
  function mentionBoxes(context, text) {
    if (!text.value.trim()) {
      return [];
    }
    context.save();
    const { lines, lineHeight, top } = layoutText(context, text);
    const mentions = [];
    lines.forEach((line, index) => {
      const left = text.x - context.measureText(line).width / 2;
      for (const { username, offset, width } of lineMentions(context, line)) {
        mentions.push({
          username,
          box: {
            x: (left + offset + width / 2) / STORY.width,
            y: (top + (index + 0.5) * lineHeight) / STORY.height,
            width: width / STORY.width,
            height: lineHeight / STORY.height,
          },
        });
      }
    });
    context.restore();
    return mentions;
  }

  function drawStrokes(context, strokes) {
    context.save();
    context.lineCap = "round";
    context.lineJoin = "round";
    for (const { color, size, points } of strokes) {
      context.strokeStyle = color;
      context.lineWidth = size;
      context.beginPath();
      context.moveTo(points[0].x, points[0].y);
      // A single point still draws a dot thanks to the round cap.
      for (const point of points) {
        context.lineTo(point.x, point.y);
      }
      context.stroke();
    }
    context.restore();
  }

  // Shortcodes are the media ID in base 64.
  const SHORTCODE_ALPHABET =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  function shortcodeMediaId(shortcode) {
    let id = 0n;
    for (const char of shortcode.slice(0, 11)) {
      id = id * 64n + BigInt(SHORTCODE_ALPHABET.indexOf(char));
    }
    return id.toString();
  }

  function shortcodeOf(value) {
    const trimmed = value.trim();
    if (/^[\w-]{5,}$/.test(trimmed)) {
      return trimmed;
    }
    try {
      return new URL(trimmed, location.href).pathname.match(POST_PATH)?.[1];
    } catch {
      return undefined;
    }
  }

  // Instagram's API wants the web app's ID, which its pages carry.
  function appId() {
    return (
      document.documentElement.innerHTML.match(/"APP_ID":"(\d+)"/)?.[1] ??
      "936619743392459"
    );
  }

  // Instagram's own requests carry headers that identify the web app and the
  // session. Video stories go out without Instagram's composer, so they reuse
  // the latest of each.
  const SESSION_HEADER =
    /^x-(csrftoken|ig-app-id|asbd-id|instagram-ajax|ig-www-claim|web-device-id|web-session-id|mid)$/i;
  const sessionHeaders = {};
  const nativeSetRequestHeader = XMLHttpRequest.prototype.setRequestHeader;
  XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
    if (SESSION_HEADER.test(name)) {
      sessionHeaders[name.toLowerCase()] = value;
    }
    return nativeSetRequestHeader.apply(this, arguments);
  };
  function apiHeaders() {
    return {
      "x-csrftoken": document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/)?.[1],
      "x-ig-app-id": appId(),
      "x-requested-with": "XMLHttpRequest",
      ...sessionHeaders,
    };
  }

  async function failure(response) {
    const text = await response.text();
    let detail;
    try {
      detail = JSON.parse(text).message;
    } catch {
      // An HTML error page says nothing useful.
      detail = text.trimStart().startsWith("<") ? "" : text.slice(0, 200);
    }
    return new Error(
      detail
        ? fill(TEXT.errors.instagramAnsweredWith, {
            status: response.status,
            detail,
          })
        : fill(TEXT.errors.instagramAnswered, { status: response.status }),
    );
  }

  // Names the step in a network failure, which fetch only reports as "Failed
  // to fetch". `failed` is the step's error from strings.js.
  async function send(failed, url, options) {
    try {
      return await fetch(url, options);
    } catch (error) {
      throw new Error(fill(failed, { reason: error.message }));
    }
  }

  // Instagram's web search is a GraphQL query whose request carries the
  // session's fields. Its own latest GraphQL request supplies them, and its
  // own search supplies the query's current ID; neither is ever logged.
  const GRAPHQL_URL = /\/api\/graphql\/?$/;
  const SEARCH_QUERY = "PolarisSearchBoxRefetchableQuery";
  let graphqlFields;
  let searchDocId = "27706427925724183";
  const graphqlRequests = new WeakMap();
  const nativeOpen = XMLHttpRequest.prototype.open;
  const nativeSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url) {
    graphqlRequests.set(
      this,
      method.toUpperCase() === "POST" && GRAPHQL_URL.test(String(url)),
    );
    return nativeOpen.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function (body) {
    if (graphqlRequests.get(this) && typeof body === "string") {
      const fields = new URLSearchParams(body);
      if (fields.has("fb_dtsg")) {
        graphqlFields = fields;
      }
      if (fields.get("fb_api_req_friendly_name") === SEARCH_QUERY) {
        searchDocId = fields.get("doc_id") ?? searchDocId;
      }
    }
    return nativeSend.apply(this, arguments);
  };

  // Usernames found by search, with their user IDs.
  const userIds = new Map();
  const searches = new Map();
  const searchSession = crypto.randomUUID();

  // Resolves to up to 6 accounts matching the query.
  function searchUsers(query) {
    const key = query.toLowerCase();
    if (!searches.has(key)) {
      const search = runSearch(query);
      searches.set(key, search);
      // A failed search is tried again next time.
      search.catch(() => searches.delete(key));
    }
    return searches.get(key);
  }

  async function runSearch(query) {
    if (!graphqlFields) {
      throw new Error(TEXT.errors.notLoaded);
    }
    const fields = new URLSearchParams(graphqlFields);
    fields.set("fb_api_caller_class", "RelayModern");
    fields.set("fb_api_req_friendly_name", SEARCH_QUERY);
    fields.set("server_timestamps", "true");
    fields.set("doc_id", searchDocId);
    fields.set(
      "variables",
      JSON.stringify({
        data: {
          context: "blended",
          include_reel: "true",
          query,
          rank_token: "",
          search_session_id: searchSession,
          search_surface: "web_top_search",
        },
        hasQuery: true,
      }),
    );
    const response = await fetch("/api/graphql", {
      method: "POST",
      headers: {
        ...apiHeaders(),
        "content-type": "application/x-www-form-urlencoded",
        "x-fb-friendly-name": SEARCH_QUERY,
        "x-fb-lsd": fields.get("lsd") ?? "",
      },
      body: fields,
    });
    if (!response.ok) {
      throw await failure(response);
    }
    const data = await response.json();
    const users = data.data?.xdt_api__v1__fbsearch__topsearch_connection?.users;
    if (!users) {
      throw new Error(
        data.errors?.[0]?.message ?? TEXT.errors.searchUnreadable,
      );
    }
    for (const { user } of users) {
      userIds.set(user.username.toLowerCase(), String(user.pk));
    }
    return users.slice(0, 6).map(({ user }) => ({
      username: user.username,
      name: user.full_name,
      picture: user.profile_pic_url,
    }));
  }

  // Resolves to the account's user ID, or null when there is no such account.
  async function lookUpUser(username) {
    if (!userIds.has(username)) {
      try {
        await searchUsers(username);
      } catch (error) {
        throw new Error(
          fill(TEXT.errors.accountLookupFailed, { reason: error.message }),
        );
      }
    }
    return userIds.get(username) ?? null;
  }

  // Instagram's phone layout only takes photos for stories, so video stories
  // go up the way its desktop site uploads videos for posts, then share with
  // the phone apps' story video fields. `handOff` tells audience.js what to
  // add to the share, and runs before each attempt.
  async function postVideoStory(file, { width, height, durationMs }, handOff) {
    const uploadId = String(Date.now());
    // i.instagram.com refuses cross-origin requests with these headers, so
    // upload to the same endpoint on this origin.
    const upload = await send(
      TEXT.errors.uploadFailed,
      `/rupload_igvideo/fb_uploader_${uploadId}`,
      {
        method: "POST",
        headers: {
          ...apiHeaders(),
          Offset: "0",
          "X-Entity-Length": String(file.size),
          "X-Entity-Name": `fb_uploader_${uploadId}`,
          "X-Instagram-Rupload-Params": JSON.stringify({
            "client-passthrough": "1",
            is_unified_video: "0",
            extract_cover_frame: "1",
            for_album: false,
            is_sidecar: "0",
            media_type: 2,
            upload_id: uploadId,
            upload_media_duration_ms: durationMs,
            upload_media_height: height,
            upload_media_width: width,
            video_format: file.type,
            video_transform: null,
          }),
        },
        body: file,
      },
    );
    if (!upload.ok) {
      throw await failure(upload);
    }
    const seconds = String(durationMs / 1000);
    const body = new URLSearchParams({
      upload_id: uploadId,
      caption: "",
      configure_mode: "1",
      source_type: "4",
      length: seconds,
      clips: JSON.stringify([{ length: seconds, source_type: "4" }]),
      poster_frame_index: "0",
      audio_muted: "false",
      filter_type: "0",
      video_result: "",
    }).toString();
    // Instagram processes the video after the upload and says so until done.
    for (let attempt = 0; attempt < 30; attempt++) {
      handOff();
      const response = await send(
        TEXT.errors.shareFailed,
        "/api/v1/media/configure_to_story/?video=1",
        {
          method: "POST",
          credentials: "include",
          headers: {
            ...apiHeaders(),
            "content-type": "application/x-www-form-urlencoded",
          },
          body,
        },
      );
      if (response.status === 202) {
        await wait(2000);
        continue;
      }
      if (!response.ok) {
        const error = await failure(response);
        if (/transcode/i.test(error.message)) {
          await wait(2000);
          continue;
        }
        throw error;
      }
      return;
    }
    throw new Error(TEXT.errors.videoNotProcessed);
  }

  async function loadImage(url) {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(
        fill(TEXT.errors.instagramAnswered, { status: response.status }),
      );
    }
    return createImageBitmap(await response.blob());
  }

  // Everything needed to draw a post's card: its first photo or the cover of
  // its video, and who posted it. A video is only needed once Done records
  // it, so it downloads meanwhile, to a promised blob URL.
  async function loadPost(shortcode) {
    const response = await fetch(
      `/api/v1/media/${shortcodeMediaId(shortcode)}/info/`,
      { headers: { "X-IG-App-ID": appId() } },
    );
    if (!response.ok) {
      throw new Error(
        fill(TEXT.errors.instagramAnswered, { status: response.status }),
      );
    }
    const [item] = (await response.json()).items ?? [];
    if (!item) {
      throw new Error(TEXT.errors.postMissing);
    }
    const media = item.carousel_media?.[0] ?? item;
    const [videoVersion] = media.video_versions ?? [];
    const video =
      videoVersion &&
      fetch(videoVersion.url)
        .then((result) => result.blob())
        .then((blob) => URL.createObjectURL(blob));
    // Reported when Done waits for it, not as an unhandled rejection.
    video?.catch(() => {});
    const [image, avatar] = await Promise.all([
      loadImage(media.image_versions2.candidates[0].url),
      loadImage(item.user.profile_pic_url).catch(() => null),
    ]);
    return {
      // The ID in JSON is a string; pk is a number too large to be exact.
      mediaId: String(item.id).split("_")[0],
      username: item.user.username,
      image,
      avatar,
      video,
      duration: media.video_duration ?? 0,
    };
  }

  // A post's card is a white rounded card with the poster above the photo,
  // like the phone apps draw, centered and then scaled and moved by the
  // editor's photo tool.
  const CARD = { width: 864, maxMedia: 1152, header: 112, radius: 36 };
  function cardRect({ post, zoom, x, y }) {
    const aspect = post.image.height / post.image.width;
    const media = Math.min(CARD.width * aspect, CARD.maxMedia) * zoom;
    const width = (media / aspect) | 0;
    const header = CARD.header * zoom;
    const height = header + media;
    return {
      left: (STORY.width - width) / 2 + x,
      top: (STORY.height - height) / 2 + y,
      width,
      height,
      header,
      scale: zoom,
    };
  }

  function drawCard(context, base, frame) {
    const { left, top, width, height, header, scale } = cardRect(base);
    const radius = CARD.radius * scale;
    context.drawImage(base.backdrop, 0, 0);
    context.save();
    context.shadowColor = "rgba(0, 0, 0, 0.35)";
    context.shadowBlur = 40 * scale;
    context.fillStyle = "#fff";
    context.beginPath();
    context.roundRect(left, top, width, height, radius);
    context.fill();
    context.restore();

    context.save();
    context.beginPath();
    context.roundRect(left, top, width, height, radius);
    context.clip();
    context.drawImage(frame, left, top + header, width, height - header);
    context.restore();

    const avatarSize = 64 * scale;
    const avatarX = left + 28 * scale;
    const avatarY = top + (header - avatarSize) / 2;
    if (base.post.avatar) {
      context.save();
      context.beginPath();
      context.arc(
        avatarX + avatarSize / 2,
        avatarY + avatarSize / 2,
        avatarSize / 2,
        0,
        Math.PI * 2,
      );
      context.clip();
      context.drawImage(
        base.post.avatar,
        avatarX,
        avatarY,
        avatarSize,
        avatarSize,
      );
      context.restore();
    }
    context.fillStyle = "#262626";
    context.font = `700 ${34 * scale}px system-ui, sans-serif`;
    context.textBaseline = "middle";
    context.fillText(
      base.post.username,
      avatarX + avatarSize + 20 * scale,
      top + header / 2,
      width - avatarSize - 76 * scale,
    );
  }

  // Where the card sits, as fractions of the story, for Instagram's tap area.
  function cardSticker(base) {
    const { left, top, width, height } = cardRect(base);
    return {
      x: (left + width / 2) / STORY.width,
      y: (top + height / 2) / STORY.height,
      width: width / STORY.width,
      height: height / STORY.height,
    };
  }

  // Instagram takes MP4 uploads; Firefox can only record WebM.
  const RECORDING_TYPES = [
    "video/mp4;codecs=avc1.42E01F,opus",
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm",
  ];
  const MAX_VIDEO_SECONDS = 60;

  // Whether a video's current frame can be copied into a 2D canvas, which
  // Firefox for Android cannot do for video its hardware decodes.
  function drawsIn2d(video) {
    const canvas = element("canvas", { width: 1, height: 1 });
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(video, 0, 0, 1, 1);
    return context.getImageData(0, 0, 1, 1).data[3] > 0;
  }

  // Returns a function that copies a video's current frame through WebGL,
  // which can read what the 2D canvas cannot, and returns a canvas holding
  // it. Returns null without WebGL.
  function webglFrames(width, height) {
    const canvas = element("canvas", { width, height });
    const gl = canvas.getContext("webgl", { preserveDrawingBuffer: true });
    if (!gl) {
      return null;
    }
    const shader = (type, source) => {
      const compiled = gl.createShader(type);
      gl.shaderSource(compiled, source);
      gl.compileShader(compiled);
      return compiled;
    };
    const program = gl.createProgram();
    gl.attachShader(
      program,
      shader(
        gl.VERTEX_SHADER,
        "attribute vec2 p; varying vec2 uv; void main() { uv = vec2(p.x, -p.y) * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }",
      ),
    );
    gl.attachShader(
      program,
      shader(
        gl.FRAGMENT_SHADER,
        "precision mediump float; varying vec2 uv; uniform sampler2D frame; void main() { gl_FragColor = texture2D(frame, uv); }",
      ),
    );
    gl.linkProgram(program);
    gl.useProgram(program);
    // Two triangles covering the canvas.
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    const position = gl.getAttribLocation(program, "p");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    // Video sizes are rarely powers of two, which WebGL 1 only samples
    // without mipmaps or repeats.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return (video) => {
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        video,
      );
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return canvas;
    };
  }

  // Browsers record WebM without its length, or as 0 in Firefox's case, which
  // Instagram refuses. This sets the Duration in the file's Segment Info.
  // Returns the bytes unchanged if they are not laid out as a recorder writes
  // them.
  function withWebmDuration(bytes, durationMs) {
    // EBML IDs keep their length marker; sizes drop it. All-ones is unknown.
    const readId = (at) => {
      const length = Math.clz32(bytes[at]) - 23;
      let id = 0;
      for (let i = 0; i < length; i++) {
        id = id * 256 + bytes[at + i];
      }
      return { id, length };
    };
    const readSize = (at) => {
      const length = Math.clz32(bytes[at]) - 23;
      let size = bytes[at] & (0xff >> length);
      let unknown = size === 0xff >> length;
      for (let i = 1; i < length; i++) {
        size = size * 256 + bytes[at + i];
        unknown &&= bytes[at + i] === 0xff;
      }
      return { size: unknown ? Infinity : size, length };
    };
    const element = (at) => {
      const id = readId(at);
      const size = readSize(at + id.length);
      const data = at + id.length + size.length;
      return { id: id.id, sizeAt: at + id.length, size: size.size, data };
    };
    const SEGMENT = 0x18538067;
    const INFO = 0x1549a966;
    const TIMECODE_SCALE = 0x2ad7b1;
    const DURATION = 0x4489;
    const header = element(0);
    if (header.size === Infinity) {
      return bytes;
    }
    const segment = element(header.data + header.size);
    if (segment.id !== SEGMENT) {
      return bytes;
    }
    let at = segment.data;
    while (at < bytes.length) {
      const child = element(at);
      if (child.size === Infinity) {
        return bytes;
      }
      if (child.id === INFO) {
        let scale = 1000000;
        let existing;
        for (let inner = child.data; inner < child.data + child.size;) {
          const field = element(inner);
          if (field.id === TIMECODE_SCALE) {
            scale = 0;
            for (let i = 0; i < field.size; i++) {
              scale = scale * 256 + bytes[field.data + i];
            }
          } else if (field.id === DURATION) {
            existing = field;
          }
          inner = field.data + field.size;
        }
        const ticks = (durationMs * 1000000) / scale;
        if (existing) {
          if (existing.size !== 4 && existing.size !== 8) {
            return bytes;
          }
          const result = bytes.slice();
          const view = new DataView(result.buffer);
          if (existing.size === 8) {
            view.setFloat64(existing.data, ticks);
          } else {
            view.setFloat32(existing.data, ticks);
          }
          return result;
        }
        // The Info's size grows by the new element, written as 8 bytes so
        // any size fits.
        const end = child.data + child.size;
        const size = new Uint8Array(8);
        const grown = child.size + 11;
        new DataView(size.buffer).setUint32(4, grown);
        size[0] = 0x01;
        const duration = new Uint8Array(11);
        duration.set([0x44, 0x89, 0x88]);
        new DataView(duration.buffer).setFloat64(3, ticks);
        const result = new Uint8Array(
          bytes.length - (child.data - child.sizeAt) + 8 + 11,
        );
        result.set(bytes.subarray(0, child.sizeAt));
        result.set(size, child.sizeAt);
        result.set(bytes.subarray(child.data, end), child.sizeAt + 8);
        result.set(duration, child.sizeAt + 8 + child.size);
        result.set(bytes.subarray(end), child.sizeAt + 8 + child.size + 11);
        return result;
      }
      at = child.data + child.size;
    }
    return bytes;
  }

  // Maps a pointer position onto the story canvas, which is letterboxed by
  // object-fit.
  function storyPoint(canvas, event) {
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(
      rect.width / STORY.width,
      rect.height / STORY.height,
    );
    return {
      x:
        (event.clientX - rect.left - (rect.width - STORY.width * scale) / 2) /
        scale,
      y:
        (event.clientY - rect.top - (rect.height - STORY.height * scale) / 2) /
        scale,
    };
  }

  // Mirrors how a file input's accept attribute filters the picker.
  function accepts(input, file) {
    const tokens = input.accept
      .split(",")
      .map((token) => token.trim().toLowerCase())
      .filter(Boolean);
    const name = file.name.toLowerCase();
    const type = file.type.toLowerCase();
    return (
      tokens.length === 0 ||
      tokens.some((token) =>
        token.startsWith(".")
          ? name.endsWith(token)
          : token.endsWith("/*")
            ? type.startsWith(token.slice(0, -1))
            : type === token,
      )
    );
  }

  function attach(input, file) {
    const transfer = new DataTransfer();
    transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  let discardHost;

  // Instagram's mobile web composer offers no way out other than sharing, so
  // add one that returns to the feed. It goes away once Instagram navigates
  // home itself, as it does after sharing.
  function showDiscard(closeFriends) {
    discardHost?.remove();
    const host = element("div");
    const root = host.attachShadow({ mode: "closed" });
    root.adoptedStyleSheets = [styles];
    const floating = element("div", { className: "floating" });
    floating.append(
      confirmingButton(
        TEXT.buttons.discard,
        TEXT.buttons.confirmDiscard,
        () => {
          // So audience.js does not take the trip home for a share.
          window.dispatchEvent(new CustomEvent("ig-plus:discard"));
          location.assign("/");
        },
      ),
    );
    if (closeFriends) {
      floating.append(
        element("span", {
          className: "badge",
          textContent: TEXT.labels.closeFriends,
        }),
      );
    }
    root.append(floating);
    document.documentElement.append(host);
    discardHost = host;

    const removeOnHome = (event) => {
      if (new URL(event.destination.url).pathname === "/") {
        host.remove();
        navigation.removeEventListener("navigate", removeOnHome);
      }
    };
    navigation.addEventListener("navigate", removeOnHome);
  }

  // The notice for each status audience.js reports.
  const SHARE_NOTICES = {
    "close-friends": TEXT.notices.closeFriends,
    public: TEXT.notices.public,
    unknown: TEXT.notices.unknown,
    blocked: TEXT.notices.blocked,
    "blocked-facebook": TEXT.notices.blockedFacebook,
    shared: TEXT.notices.shared,
    untagged: TEXT.notices.untagged,
    unseen: TEXT.notices.unseen,
    "unseen-facebook": TEXT.notices.unseenFacebook,
  };

  // audience.js reports how a close friends share went.
  const SUCCESS = new Set(["close-friends", "shared"]);
  window.addEventListener("ig-plus:shared", (event) => {
    const { status, reason } = event.detail;
    showNotice(
      reason
        ? fill(TEXT.notices.withReason, {
            notice: SHARE_NOTICES[status],
            reason,
          })
        : SHARE_NOTICES[status],
      SUCCESS.has(status),
    );
  });

  // Shows a notice at the top of the page until it is tapped, or for a few
  // seconds if it reports a success.
  function showNotice(text, success) {
    const host = element("div");
    const root = host.attachShadow({ mode: "closed" });
    root.adoptedStyleSheets = [styles];
    const notice = element("div", {
      className: success ? "notice" : "notice warning",
      textContent: text,
      onclick: () => host.remove(),
    });
    root.append(notice);
    document.documentElement.append(host);
    if (success) {
      setTimeout(() => host.remove(), 5000);
    }
  }

  // background.js reports Google Photos failures as "code" or "code:detail".
  function photosReason(message) {
    const [code, detail] = message.split(/:(.*)/s);
    const reason = TEXT.errors.photos[code];
    return reason === undefined ? message : fill(reason, { detail });
  }

  // This script runs in the page's world and cannot reach the extension, so
  // bridge.js answers these requests: "googlePhoto" resolves to the picked
  // File or null, and "uiFont" to the bytes of Callie's Nunito.
  function askExtension(request) {
    const id = crypto.randomUUID();
    return new Promise((resolve, reject) => {
      const onMessage = (event) => {
        const { data } = event;
        if (
          event.source !== window ||
          data?.type !== "ig-plus:answer" ||
          data.id !== id
        ) {
          return;
        }
        window.removeEventListener("message", onMessage);
        if (data.error) {
          reject(new Error(data.error));
        } else {
          resolve(data.result);
        }
      };
      window.addEventListener("message", onMessage);
      window.postMessage({ type: "ig-plus:ask", id, request }, location.origin);
    });
  }

  let fontLoaded = false;
  // Instagram's CSP may block fonts the page loads, but not ones built from
  // bytes. Without the font, the styles fall back to the system's.
  async function loadFont() {
    if (fontLoaded) {
      return;
    }
    fontLoaded = true;
    try {
      const font = new FontFace("Nunito", await askExtension("uiFont"), {
        weight: "200 1000",
      });
      document.fonts.add(await font.load());
    } catch (error) {
      console.warn("IG Plus could not load Nunito:", error);
    }
  }

  // Opens the camera for Instagram's story file input, or, from the feed's
  // "Add to story", the editor with that post before the input exists.
  async function showCamera(input, shortcode) {
    loadFont();
    const host = element("div");
    const root = host.attachShadow({ mode: "closed" });
    root.adoptedStyleSheets = [styles];

    const videoProperties = { autoplay: true, muted: true, playsInline: true };
    const backdrop = element("video", {
      ...videoProperties,
      className: "backdrop",
    });
    const video = element("video", { ...videoProperties, className: "main" });
    const review = element("canvas", { ...STORY, hidden: true });
    const switchCamera = element("button", {
      className: "switch-camera",
      ariaLabel: TEXT.labels.switchCamera,
      hidden: true,
    });
    switchCamera.append(icon("switchCamera"));
    const stage = element("div", { className: "stage" });
    stage.append(
      backdrop,
      video,
      review,
      element("div", { className: "guide" }),
      switchCamera,
    );

    const message = element("div", {
      className: "message",
      textContent: TEXT.messages.startingCamera,
    });
    const fileInput = element("input", {
      type: "file",
      accept: "image/*,video/*",
      hidden: true,
    });

    const swatchList = element("div", { className: "swatches" });
    const swatchButtons = BACKGROUNDS.map((background) => {
      const swatch = element("button", { className: "swatch" });
      swatch.style.background = cssBackground(background);
      swatch.onclick = () => pickBackground(swatch, background);
      return swatch;
    });
    swatchList.append(...swatchButtons);
    const previous = element("button", {
      className: "arrow",
      ariaLabel: TEXT.labels.previousColors,
    });
    previous.append(icon("left"));
    const next = element("button", {
      className: "arrow",
      ariaLabel: TEXT.labels.moreColors,
    });
    next.append(icon("right"));
    const swatches = element("div", { className: "picker", hidden: true });
    swatches.append(previous, swatchList, next);

    const zoomInput = element("input", {
      type: "range",
      min: 0.5,
      max: 5,
      step: 0.01,
      value: 1,
    });
    const photoRow = element("div", { className: "row" });
    photoRow.append(
      element("span", { textContent: TEXT.labels.zoom }),
      zoomInput,
    );

    const toolButtons = {
      photo: element("button", { textContent: TEXT.buttons.photo }),
      text: element("button", { textContent: TEXT.buttons.text }),
      brush: element("button", { textContent: TEXT.buttons.brush }),
    };
    const toolRow = element("div", { className: "row tools" });
    toolRow.append(...Object.values(toolButtons));

    const brushSwatches = element("div", { className: "row" });
    const brushButtons = BRUSH_COLORS.map((color) => {
      const swatch = element("button", { className: "swatch small" });
      swatch.style.background = color;
      swatch.onclick = () => pickBrush(color);
      return swatch;
    });
    brushSwatches.append(...brushButtons);
    const brushSizeInput = element("input", {
      type: "range",
      min: 4,
      max: 60,
      value: 16,
    });
    const undo = element("button", { textContent: TEXT.buttons.undo });
    const clear = element("button", { textContent: TEXT.buttons.clear });
    const brushSizeRow = element("div", { className: "row" });
    brushSizeRow.append(
      element("span", { textContent: TEXT.labels.brushSize }),
      brushSizeInput,
      undo,
      clear,
    );

    const textInput = element("textarea", {
      rows: 2,
      placeholder: TEXT.placeholders.text,
    });
    const suggestions = element("div", {
      className: "suggestions",
      role: "listbox",
      hidden: true,
    });
    const mentionField = element("div", { className: "mention-field" });
    mentionField.append(textInput, suggestions);
    const sizeInput = element("input", {
      type: "range",
      min: 40,
      max: 180,
      value: 80,
    });
    const fontButton = element("button", { textContent: FONTS[0].name });
    // A round plus beside the text box, since the row below is full.
    const newTextButton = element("button", {
      className: "primary icon-button",
      ariaLabel: TEXT.buttons.newText,
      title: TEXT.buttons.newText,
    });
    newTextButton.append(icon("plus"));
    const textRow = element("div", { className: "row" });
    textRow.append(mentionField, newTextButton);
    const styleButton = element("button", {
      textContent: TEXT.buttons.textStyle,
    });
    const sizeRow = element("div", { className: "row" });
    sizeRow.append(
      element("span", { textContent: TEXT.labels.textSize }),
      sizeInput,
      fontButton,
      styleButton,
    );
    const controls = element("div", { className: "controls", hidden: true });
    // Each tool shows only its own controls.
    const toolControls = {
      photo: [photoRow],
      text: [textRow, sizeRow],
      brush: [brushSwatches, brushSizeRow],
    };
    controls.append(
      toolRow,
      photoRow,
      textRow,
      sizeRow,
      brushSwatches,
      brushSizeRow,
    );

    const cancel = element("button", {
      className: "destructive",
      textContent: TEXT.buttons.cancel,
    });
    const choose = element("button", { textContent: TEXT.buttons.chooseFile });
    // Firefox for Android cannot finish Google's sign-in, and real phones
    // are the only native phone tabs.
    const googlePhotos = element("button", {
      textContent: TEXT.buttons.googlePhotos,
      hidden: document.documentElement.dataset.igPlusPhone === "native",
    });
    const sharePost = element("button", {
      textContent: TEXT.buttons.sharePost,
    });
    const linkInput = element("input", {
      type: "text",
      placeholder: TEXT.placeholders.postLink,
    });
    const openLink = element("button", {
      className: "primary",
      textContent: TEXT.buttons.openLink,
    });
    const linkRow = element("div", { className: "row link", hidden: true });
    linkRow.append(linkInput, openLink);
    const colors = element("button", { textContent: TEXT.buttons.colors });
    const framing = element("button", { textContent: TEXT.buttons.crop });
    const take = element("button", {
      className: "primary",
      textContent: TEXT.buttons.takePhoto,
      disabled: true,
    });
    const cameraBar = element("div", { className: "bar" });
    cameraBar.append(
      cancel,
      choose,
      googlePhotos,
      sharePost,
      colors,
      framing,
      take,
    );

    const back = element("button");
    const done = element("button", {
      className: "primary",
      textContent: TEXT.buttons.done,
    });
    const checkbox = (label, checked) => {
      const input = element("input", { type: "checkbox", checked });
      const box = element("span", { className: "box" });
      box.append(icon("check"), icon("cross"));
      const toggle = element("label", { className: "check" });
      toggle.append(input, box, element("span", { textContent: label }));
      return { input, toggle };
    };
    // Sharing settings move to whichever bar is showing, since videos skip
    // the editor.
    const audience = checkbox(TEXT.labels.closeFriends, false);
    // Instagram cross-posts to Facebook when the account is set to, and its
    // web composer cannot turn that off for one story.
    const facebook = checkbox(TEXT.labels.facebook, true);
    // Close friends stories never go to Facebook.
    let facebookAvailable = true;
    const updateFacebook = () => {
      const allowed = facebookAvailable && !audience.input.checked;
      facebook.input.disabled = !allowed;
      facebook.input.checked = allowed;
    };
    const setFacebookAvailable = (available) => {
      facebookAvailable = available;
      facebook.toggle.title = available ? "" : TEXT.descriptions.facebookVideo;
      updateFacebook();
    };
    audience.input.onchange = updateFacebook;
    const sharing = element("span", { className: "row" });
    sharing.append(audience.toggle, facebook.toggle);
    cameraBar.insertBefore(sharing, take);
    const reviewBar = element("div", { className: "bar", hidden: true });
    reviewBar.append(back, done);

    const overlay = element("div", { className: "overlay" });
    overlay.append(
      stage,
      message,
      linkRow,
      swatches,
      controls,
      cameraBar,
      reviewBar,
    );
    root.append(overlay, fileInput);
    document.documentElement.append(host);

    let stream;
    // Phones start on the back camera; computers have only the one.
    let facing = "environment";
    let cameras = 0;
    // Either { colors }, { image, zoom, x, y }, or { post, zoom, x, y }.
    let base;
    // Set while Done makes and hands off the story.
    let busy = false;
    // How long the last recorded video actually runs.
    let recordedMs = 0;
    let tool = "text";
    let lastPoint;
    const brush = { color: BRUSH_COLORS[0], size: 16 };
    const strokes = [];
    // The story's text blocks, and the one the text controls edit.
    const texts = [
      {
        value: "",
        x: STORY.width / 2,
        y: STORY.height / 2,
        size: 80,
        style: 0,
        font: 0,
      },
    ];
    let text = texts[0];
    // Where a dragged block was grabbed, so it does not jump to the finger.
    let grab = { x: 0, y: 0 };

    // A shared video's card shows its cover frame until it records.
    const draw = (frame) => {
      const context = review.getContext("2d");
      if (base.colors) {
        drawBackground(context, base.colors);
      } else if (base.post) {
        drawCard(context, base, frame ?? base.post.image);
      } else {
        drawPhoto(context, base);
      }
      drawStrokes(context, strokes);
      for (const block of texts) {
        drawText(context, block);
      }
    };
    // Input can arrive several times a frame, so draw at most once a frame.
    let frame = 0;
    const render = () => {
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        draw();
      });
    };
    const flush = () => {
      if (frame) {
        cancelAnimationFrame(frame);
        frame = 0;
        draw();
      }
    };
    const showMessage = (value) => {
      message.textContent = value;
      message.hidden = !value;
    };
    // "camera" shows the live view; "photo" and "colors" are the editor.
    const setMode = (mode, backLabel = TEXT.buttons.back) => {
      const editing = mode !== "camera";
      linkRow.hidden = true;
      backdrop.hidden = video.hidden = cameraBar.hidden = editing;
      switchCamera.hidden = editing || cameras < 2;
      review.hidden = controls.hidden = reviewBar.hidden = !editing;
      message.hidden = editing || !message.textContent;
      swatches.hidden = mode !== "colors";
      toolButtons.photo.hidden = mode !== "photo";
      back.textContent = backLabel;
      const bar = editing ? reviewBar : cameraBar;
      bar.insertBefore(sharing, bar.lastElementChild);
    };
    const setTool = (name) => {
      tool = name;
      for (const [key, button] of Object.entries(toolButtons)) {
        button.ariaPressed = String(key === name);
        for (const control of toolControls[key]) {
          control.hidden = key !== name;
        }
      }
    };
    const pickBrush = (color) => {
      brush.color = color;
      brushButtons.forEach((button, index) =>
        button.classList.toggle("selected", BRUSH_COLORS[index] === color),
      );
    };
    pickBrush(brush.color);
    const setZoom = (zoom) => {
      base.zoom = Math.min(
        Math.max(zoom, Number(zoomInput.min)),
        Number(zoomInput.max),
      );
      zoomInput.value = base.zoom;
      render();
    };
    const releasePost = () => {
      base?.post?.video?.then(URL.revokeObjectURL, () => {});
    };
    const editPhoto = (image, fill, backLabel) => {
      setFacebookAvailable(true);
      const fillZoom = fitScale(image, "cover") / fitScale(image, "contain");
      zoomInput.max = Math.max(5, fillZoom);
      toolButtons.photo.textContent = TEXT.buttons.photo;
      releasePost();
      base = { image, backdrop: blurredBackdrop(image), zoom: 1, x: 0, y: 0 };
      strokes.length = 0;
      setZoom(fill ? fillZoom : 1);
      setTool("photo");
      setMode("photo", backLabel);
    };
    const editPost = (post) => {
      done.disabled = false;
      zoomInput.max = 1.2;
      toolButtons.photo.textContent = TEXT.buttons.post;
      releasePost();
      base = {
        post,
        backdrop: blurredBackdrop(post.image),
        zoom: 1,
        x: 0,
        y: 0,
      };
      strokes.length = 0;
      // Videos start as large as the card goes.
      setZoom(post.video ? Number(zoomInput.max) : 1);
      setTool("photo");
      setMode("photo", input ? TEXT.buttons.back : TEXT.buttons.cancel);
      // Video stories skip Instagram's composer, which is what knows the
      // Facebook account to cross-post to.
      setFacebookAvailable(!post.video);
      if (post.video) {
        const seconds = Math.ceil(Math.min(post.duration, MAX_VIDEO_SECONDS));
        showMessage(fill(TEXT.messages.videoWillRecord, { seconds }));
        message.hidden = false;
      }
    };
    const pickBackground = (swatch, background) => {
      swatchButtons.forEach((button) =>
        button.classList.toggle("selected", button === swatch),
      );
      releasePost();
      setFacebookAvailable(true);
      base = { colors: background };
      render();
    };
    const close = () => {
      stream?.getTracks().forEach((track) => track.stop());
      releasePost();
      host.remove();
    };
    // Resolves to whether Instagram took the file.
    const handOff = async (file, mentions = []) => {
      const reshare = base?.post
        ? { mediaId: base.post.mediaId, card: cardSticker(base) }
        : null;
      const closeFriends = audience.input.checked;
      const skipFacebook = !facebook.input.checked;
      const tellAudience = () =>
        window.dispatchEvent(
          new CustomEvent("ig-plus:handoff", {
            detail: { closeFriends, skipFacebook, reshare, mentions },
          }),
        );
      if (file.type.startsWith("video/") && base?.post) {
        showMessage(TEXT.messages.uploadingVideo);
        try {
          await postVideoStory(
            file,
            {
              ...STORY,
              durationMs: recordedMs,
            },
            tellAudience,
          );
        } catch (error) {
          showMessage(
            fill(TEXT.errors.couldNotPost, { reason: error.message }),
          );
          return false;
        }
        close();
        // audience.js reports close friends shares itself.
        if (!closeFriends) {
          window.dispatchEvent(
            new CustomEvent("ig-plus:shared", { detail: { status: "shared" } }),
          );
        }
        return true;
      }
      let target = input;
      if (!target) {
        showMessage(TEXT.messages.openingComposer);
        try {
          target = await requestStoryInput();
        } catch (error) {
          showMessage(
            fill(TEXT.errors.couldNotPost, { reason: error.message }),
          );
          return false;
        }
      }
      if (!accepts(target, file)) {
        showMessage(
          fill(TEXT.errors.fileNotTaken, {
            type: file.type || file.name,
            accepted: target.accept,
          }),
        );
        return false;
      }
      close();
      attach(target, file);
      tellAudience();
      showDiscard(closeFriends);
      return true;
    };

    // Plays the shared video once into its card and records the story with
    // the video's sound.
    const recordVideo = async (audio) => {
      const type = RECORDING_TYPES.find((candidate) =>
        MediaRecorder.isTypeSupported(candidate),
      );
      showMessage(TEXT.messages.downloadingVideo);
      let url;
      try {
        url = await base.post.video;
      } catch (error) {
        audio.close();
        throw new Error(
          fill(TEXT.errors.videoNotDownloaded, { reason: error.message }),
        );
      }
      const source = element("video", {
        src: url,
        playsInline: true,
        className: "source",
      });
      const sound = audio.createMediaStreamDestination();
      audio.createMediaElementSource(source).connect(sound);
      const recorder = new MediaRecorder(
        new MediaStream([
          ...review.captureStream(30).getVideoTracks(),
          ...sound.stream.getAudioTracks(),
        ]),
        { mimeType: type, videoBitsPerSecond: 8_000_000 },
      );
      const chunks = [];
      recorder.ondataavailable = (event) => chunks.push(event.data);
      const stop = () => {
        if (recorder.state === "recording") {
          recorder.stop();
        }
      };
      const limit = Math.min(base.post.duration || Infinity, MAX_VIDEO_SECONDS);
      // A timer rather than animation frames, which stall when the window is
      // covered.
      let timer;
      // Decided on the first frame: null draws the video directly.
      let frames;
      const paint = () => {
        if (frames === undefined) {
          frames = drawsIn2d(source)
            ? null
            : webglFrames(source.videoWidth, source.videoHeight);
        }
        draw(frames ? frames(source) : source);
        if (source.ended || source.currentTime >= limit) {
          stop();
          return;
        }
        showMessage(
          fill(TEXT.messages.recordingVideo, {
            seconds: Math.floor(source.currentTime),
            total: Math.ceil(limit),
          }),
        );
      };
      let started;
      return new Promise((resolve, reject) => {
        recorder.onstop = async () => {
          clearInterval(timer);
          source.pause();
          source.remove();
          audio.close();
          recordedMs = Math.round(performance.now() - started);
          const fileType = type.split(";")[0];
          const extension = fileType === "video/mp4" ? "mp4" : "webm";
          let bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
          if (extension === "webm") {
            bytes = withWebmDuration(bytes, recordedMs);
          }
          resolve(
            new File([bytes], `story-${Date.now()}.${extension}`, {
              type: fileType,
            }),
          );
        };
        source.onended = stop;
        source.onerror = () => reject(new Error(TEXT.errors.videoWouldNotPlay));
        // Chrome will not play a video outside the document.
        root.append(source);
        draw();
        recorder.start();
        started = performance.now();
        source.play().then(() => {
          timer = setInterval(paint, 1000 / 30);
        }, reject);
      });
    };

    const openFile = async (file) => {
      if (!file.type.startsWith("image/")) {
        // Instagram shows a blank composer for files its input does not take.
        if (accepts(input, file)) {
          handOff(file);
        } else {
          showMessage(
            fill(TEXT.errors.fileNotTaken, {
              type: file.type || file.name,
              accepted: input.accept,
            }),
          );
        }
        return;
      }
      try {
        editPhoto(await createImageBitmap(file), false, TEXT.buttons.back);
      } catch (error) {
        showMessage(
          fill(TEXT.errors.couldNotOpenFile, {
            name: file.name,
            reason: error.message,
          }),
        );
      }
    };

    cancel.onclick = close;
    choose.onclick = () => openPicker(fileInput);
    fileInput.onchange = () => {
      const [file] = fileInput.files;
      fileInput.value = "";
      if (file) {
        openFile(file);
      }
    };
    sharePost.onclick = () => {
      linkRow.hidden = !linkRow.hidden;
      if (!linkRow.hidden) {
        const last = sessionStorage.getItem("ig-plus:post");
        linkInput.value ||= last ? `https://www.instagram.com/p/${last}/` : "";
        linkInput.focus();
        linkInput.select();
      }
    };
    linkInput.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (event.key === "Enter") {
        openLink.click();
      }
    });
    const openPost = async (shortcode) => {
      openLink.disabled = true;
      showMessage(TEXT.messages.loadingPost);
      try {
        const post = await loadPost(shortcode);
        if (host.isConnected) {
          showMessage("");
          editPost(post);
        }
      } catch (error) {
        showMessage(
          fill(TEXT.errors.couldNotLoadPost, { reason: error.message }),
        );
      } finally {
        openLink.disabled = false;
      }
    };
    openLink.onclick = () => {
      const shortcode = shortcodeOf(linkInput.value);
      if (shortcode) {
        openPost(shortcode);
      } else {
        showMessage(TEXT.errors.notPostLink);
      }
    };
    googlePhotos.onclick = async () => {
      googlePhotos.disabled = true;
      showMessage(TEXT.messages.pickGooglePhoto);
      try {
        const file = await askExtension("googlePhoto");
        showMessage("");
        if (file && host.isConnected) {
          openFile(file);
        }
      } catch (error) {
        showMessage(
          fill(TEXT.errors.googlePhotosFailed, {
            reason: photosReason(error.message),
          }),
        );
      } finally {
        googlePhotos.disabled = false;
      }
    };
    framing.onclick = () => {
      const fill = stage.classList.toggle("fill");
      framing.textContent = fill ? TEXT.buttons.whole : TEXT.buttons.crop;
    };
    colors.onclick = () => {
      const selected =
        swatchButtons.find((swatch) => swatch.classList.contains("selected")) ??
        swatchButtons[0];
      strokes.length = 0;
      pickBackground(selected, BACKGROUNDS[swatchButtons.indexOf(selected)]);
      setTool("text");
      setMode("colors");
    };
    take.onclick = () =>
      editPhoto(
        captureFrame(video, stage.classList.contains("mirrored")),
        stage.classList.contains("fill"),
        TEXT.buttons.retake,
      );
    back.onclick = () => (input ? setMode("camera") : close());
    const snapshot = () =>
      new Promise((resolve) =>
        review.toBlob(
          (blob) =>
            resolve(
              new File([blob], `story-${Date.now()}.jpg`, {
                type: "image/jpeg",
              }),
            ),
          "image/jpeg",
          0.92,
        ),
      );
    // Resolves to the mentions with their user IDs, or null after saying
    // which names are not accounts.
    const resolveMentions = async () => {
      const context = review.getContext("2d");
      const mentions = texts.flatMap((block) => mentionBoxes(context, block));
      if (!mentions.length) {
        return [];
      }
      showMessage(TEXT.messages.lookingUpMentions);
      const ids = await Promise.all(
        mentions.map(({ username }) => lookUpUser(username)),
      );
      const missing = [
        ...new Set(
          mentions
            .filter((_, index) => !ids[index])
            .map(({ username }) => `@${username}`),
        ),
      ];
      if (missing.length) {
        showMessage(
          fill(
            missing.length === 1
              ? TEXT.errors.notAccount
              : TEXT.errors.notAccounts,
            { names: missing.join(", ") },
          ),
        );
        return null;
      }
      showMessage("");
      return mentions.map(({ box }, index) => ({ userId: ids[index], box }));
    };

    done.onclick = async () => {
      if (busy) {
        return;
      }
      flush();
      busy = done.disabled = back.disabled = controls.inert = true;
      // Sound needs an audio context made within the click, before the
      // lookups wait on the network.
      const audio = base.post?.video ? new AudioContext() : null;
      // recordVideo closes the context once it has it.
      let recording = false;
      try {
        const mentions = await resolveMentions();
        if (mentions) {
          // Underlines the names the lookups just confirmed.
          draw();
          recording = Boolean(audio);
          await handOff(
            await (audio ? recordVideo(audio) : snapshot()),
            mentions,
          );
        }
      } catch (error) {
        showMessage(
          fill(TEXT.errors.couldNotMakeStory, { reason: error.message }),
        );
      } finally {
        if (audio && !recording) {
          audio.close();
        }
        busy = done.disabled = back.disabled = controls.inert = false;
      }
    };

    const updateArrows = () => {
      previous.disabled = swatchList.scrollLeft <= 0;
      next.disabled =
        swatchList.scrollLeft + swatchList.clientWidth >=
        swatchList.scrollWidth - 1;
    };
    const scrollSwatches = (direction) =>
      swatchList.scrollBy({
        left: direction * swatchList.clientWidth * 0.8,
        behavior: "smooth",
      });
    previous.onclick = () => scrollSwatches(-1);
    next.onclick = () => scrollSwatches(1);
    swatchList.onscroll = updateArrows;
    new ResizeObserver(updateArrows).observe(swatchList);

    zoomInput.oninput = () => setZoom(Number(zoomInput.value));
    for (const [name, button] of Object.entries(toolButtons)) {
      button.onclick = () => setTool(name);
    }
    brushSizeInput.oninput = () => {
      brush.size = Number(brushSizeInput.value);
    };
    undo.onclick = () => {
      strokes.pop();
      render();
    };
    clear.onclick = () => {
      strokes.length = 0;
      render();
    };

    // Suggests accounts while a mention is typed, like Instagram's apps.
    let choices = [];
    let selected = 0;
    let searchTimer;
    // Bumped whenever the suggestions close, so late results are dropped.
    let searchRound = 0;
    const hideSuggestions = () => {
      clearTimeout(searchTimer);
      searchRound++;
      choices = [];
      suggestions.hidden = true;
    };
    // The mention being typed before the caret: { query, start }.
    const typedMention = () => {
      const before = textInput.value.slice(0, textInput.selectionStart);
      const query = before.match(TYPED_MENTION)?.[1];
      return query && { query, start: before.length - query.length };
    };
    const pickSuggestion = ({ username }) => {
      const typed = typedMention();
      if (!typed) {
        return;
      }
      const after = textInput.value.slice(textInput.selectionStart);
      const insert = after.startsWith(" ") ? username : `${username} `;
      textInput.value = textInput.value.slice(0, typed.start) + insert + after;
      // After the space that follows the name, whether added or already there.
      const caret = typed.start + username.length + 1;
      textInput.setSelectionRange(caret, caret);
      text.value = textInput.value;
      hideSuggestions();
      render();
    };
    const selectSuggestion = (index) => {
      selected = (index + choices.length) % choices.length;
      [...suggestions.children].forEach((button, position) => {
        button.classList.toggle("selected", position === selected);
        button.setAttribute("aria-selected", position === selected);
      });
      suggestions.children[selected].scrollIntoView({ block: "nearest" });
    };
    const showSuggestions = (users) => {
      choices = users;
      suggestions.replaceChildren(
        ...users.map((user) => {
          const button = element("button", { type: "button", role: "option" });
          button.append(
            element("img", { src: user.picture, alt: "" }),
            `@${user.username}`,
            element("span", { textContent: user.name }),
          );
          // Keeps the text box focused, so it does not blur and hide this.
          button.onpointerdown = (event) => {
            event.preventDefault();
            pickSuggestion(user);
          };
          return button;
        }),
      );
      suggestions.hidden = !users.length;
      if (users.length) {
        selectSuggestion(0);
      }
    };
    const updateSuggestions = () => {
      const query = typedMention()?.query;
      hideSuggestions();
      if (!query) {
        return;
      }
      const round = searchRound;
      searchTimer = setTimeout(async () => {
        try {
          const users = await searchUsers(query);
          if (round === searchRound) {
            showSuggestions(users);
          }
          // Names this search confirmed are now underlined.
          render();
        } catch (error) {
          console.warn("IG Plus could not search accounts:", error.message);
        }
      }, 250);
    };

    textInput.addEventListener("keydown", (event) => {
      // Keep Instagram's keyboard shortcuts from reacting to typing.
      event.stopPropagation();
      if (!choices.length) {
        return;
      }
      const moves = { ArrowDown: 1, ArrowUp: -1 };
      if (event.key in moves) {
        selectSuggestion(selected + moves[event.key]);
      } else if (event.key === "Enter" || event.key === "Tab") {
        pickSuggestion(choices[selected]);
      } else if (event.key === "Escape") {
        hideSuggestions();
      } else {
        return;
      }
      event.preventDefault();
    });
    textInput.addEventListener("keyup", (event) => {
      if (/^(ArrowLeft|ArrowRight|Home|End)$/.test(event.key)) {
        updateSuggestions();
      }
    });
    textInput.addEventListener("click", updateSuggestions);
    textInput.addEventListener("blur", hideSuggestions);
    textInput.oninput = () => {
      text.value = textInput.value;
      updateSuggestions();
      render();
    };
    sizeInput.oninput = () => {
      text.size = Number(sizeInput.value);
      render();
    };
    fontButton.onclick = () => {
      text.font = (text.font + 1) % FONTS.length;
      fontButton.textContent = FONTS[text.font].name;
      render();
    };
    styleButton.onclick = () => {
      text.style = (text.style + 1) % TEXT_STYLES.length;
      render();
    };
    // Points the text controls at a block, dropping the last one if it was
    // left empty.
    const selectText = (block) => {
      if (block === text) {
        return;
      }
      if (!text.value.trim()) {
        texts.splice(texts.indexOf(text), 1);
      }
      text = block;
      textInput.value = block.value;
      sizeInput.value = block.size;
      fontButton.textContent = FONTS[block.font].name;
      hideSuggestions();
    };
    newTextButton.onclick = () => {
      if (text.value.trim()) {
        const block = {
          ...text,
          value: "",
          x: STORY.width / 2,
          y: STORY.height / 2,
        };
        texts.push(block);
        selectText(block);
      }
      textInput.focus();
    };

    const drag = (point) => {
      if (tool === "brush") {
        strokes.at(-1).points.push(point);
      } else if (tool === "photo" && (base.image || base.post)) {
        base.x += point.x - lastPoint.x;
        base.y += point.y - lastPoint.y;
      } else {
        text.x = point.x + grab.x;
        text.y = point.y + grab.y;
      }
      lastPoint = point;
      render();
    };
    review.addEventListener("pointerdown", (event) => {
      review.setPointerCapture(event.pointerId);
      lastPoint = storyPoint(review, event);
      if (tool === "brush") {
        strokes.push({ ...brush, points: [] });
      }
      // Dragging a block moves it; dragging elsewhere places the selected one.
      if (tool === "text") {
        const context = review.getContext("2d");
        const hit = texts.findLast((block) => {
          const bounds = textBounds(context, block);
          return (
            bounds &&
            lastPoint.x >= bounds.left &&
            lastPoint.x <= bounds.right &&
            lastPoint.y >= bounds.top &&
            lastPoint.y <= bounds.bottom
          );
        });
        if (hit) {
          selectText(hit);
        }
        grab = hit
          ? { x: hit.x - lastPoint.x, y: hit.y - lastPoint.y }
          : { x: 0, y: 0 };
      }
      drag(lastPoint);
    });
    review.addEventListener("pointermove", (event) => {
      if (review.hasPointerCapture(event.pointerId)) {
        drag(storyPoint(review, event));
      }
    });
    review.addEventListener(
      "wheel",
      (event) => {
        if (base.image || base.post) {
          event.preventDefault();
          setZoom(base.zoom * Math.exp(-event.deltaY * 0.002));
        }
      },
      { passive: false },
    );

    if (!input) {
      setMode("photo", TEXT.buttons.cancel);
      // editPost shows the canvas once the post loads.
      review.hidden = controls.hidden = true;
      done.disabled = true;
      openPost(shortcode);
      message.hidden = false;
      return;
    }
    // Resolves once the camera facing `facing` shows, or the one after
    // `previous` for cameras that do not say which way they face.
    const startCamera = async (previous) => {
      stream?.getTracks().forEach((track) => track.stop());
      take.disabled = switchCamera.disabled = true;
      const size = { width: { ideal: 1920 }, height: { ideal: 1080 } };
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { ...size, facingMode: { ideal: facing } },
          audio: false,
        });
        let settings = stream.getVideoTracks()[0].getSettings();
        if (previous && settings.deviceId === previous) {
          const devices = (await navigator.mediaDevices.enumerateDevices())
            .filter(({ kind }) => kind === "videoinput")
            .map(({ deviceId }) => deviceId);
          const next =
            devices[(devices.indexOf(previous) + 1) % devices.length];
          stream.getTracks().forEach((track) => track.stop());
          stream = await navigator.mediaDevices.getUserMedia({
            video: { ...size, deviceId: { exact: next } },
            audio: false,
          });
          settings = stream.getVideoTracks()[0].getSettings();
        }
        // Webcams rarely report a facing mode, and are mirrored like the
        // front camera. Some phone browsers only name the side in the label.
        const [track] = stream.getVideoTracks();
        stage.classList.toggle(
          "mirrored",
          settings.facingMode !== "environment" &&
            !/\b(back|rear)\b/i.test(track.label),
        );
        // Devices are only listed in full once the camera is allowed.
        cameras ||= (await navigator.mediaDevices.enumerateDevices()).filter(
          ({ kind }) => kind === "videoinput",
        ).length;
      } catch (error) {
        showMessage(
          fill(TEXT.errors.cameraUnavailable, { reason: error.message }),
        );
        // The other camera may still work.
        switchCamera.disabled = false;
        return;
      }
      if (!host.isConnected) {
        close();
        return;
      }
      video.srcObject = stream;
      backdrop.srcObject = stream;
      showMessage("");
      take.disabled = switchCamera.disabled = false;
      switchCamera.hidden = cameraBar.hidden || cameras < 2;
    };
    switchCamera.onclick = () => {
      facing = facing === "environment" ? "user" : "environment";
      startCamera(stream?.getVideoTracks()[0]?.getSettings().deviceId);
    };
    await startCamera();
  }

  // Instagram renders the feed as it scrolls, so look again whenever it
  // changes the page, at most once a frame.
  let queued = false;
  new MutationObserver(() => {
    if (!queued) {
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        addStoryButtons();
        addReelButtons();
      });
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
