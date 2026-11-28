// Reply spots: noticing when you use Claude's Reply, and turning each Reply
// you actually send into a rung on the ladder.

(() => {
  const Cairn = globalThis.Cairn;
  const { page, anchor, store, namer } = Cairn;

  const CHIP_MATCH_CHARS = 20; // how much of a quote chip must match a pending Reply

  // app: { state, change, captureSelection } from main.js.
  function createReplies(app) {
    let pending = []; // anchors of Replies clicked but not sent yet
    // Replies added to the composer with a note: { captured, note }. claude.ai
    // shows these as a pill with only the note, never the quoted text, so
    // they're matched by note instead.
    let noted = [];

    // Remember the highlighted spot when "Reply" is pressed (before Claude
    // clears the selection).
    function onPointerDown(event) {
      const tooltip = page.selectionTooltip();
      const reply = tooltip && page.replyButton(tooltip);
      if (!reply?.contains(event.target)) return;
      page.checkPage();
      const captured = app.captureSelection();
      if (captured) pending.push(captured);
    }

    // When a message is sent, each Reply still attached becomes a rung. The
    // quote vanishes from the chat once sent, so this is the only chance.
    function onSend() {
      if ((!pending.length && !noted.length) || !app.state.chatId) return;
      const typed = page.composerInput()?.innerText.trim() ?? '';

      // Plain quote chips (Reply → "Add to message" with no note).
      const chipStarts = page
        .quoteChipTexts()
        .map((text) => anchor.squash(text).replace(/…$/, '').slice(0, CHIP_MATCH_CHARS))
        .filter(Boolean);
      const sent = pending
        .filter((captured) => chipStarts.some((start) => anchor.squash(captured.quote).startsWith(start)))
        .map((captured) => ({ captured, question: typed }));

      // Note pills still attached (any removed with their × are skipped).
      const notes = page.composerQuoteNotes().map((label) => label.replace(/…$/, ''));
      for (const { captured, note } of noted) {
        if (notes.some((label) => label && note.startsWith(label))) sent.push({ captured, question: note });
      }

      pending = [];
      noted = [];
      if (sent.length) addRungs(sent);
    }

    // Sending from Reply's own popover: the popover belongs to the latest
    // Reply click. Earlier ones stay pending, since they may be waiting in
    // the composer via "Add to message".
    function onPopoverSend() {
      const captured = pending.pop();
      if (!captured || !app.state.chatId) return;
      addRungs([{ captured, question: page.replyPopoverInput()?.value.trim() ?? '' }]);
    }

    // "Add to message" from the popover (its button, or Enter). With a note,
    // claude.ai attaches a note pill instead of a quote chip, so remember the
    // note now; with no note, the usual quote chip appears and onSend finds it.
    function onPopoverAdd() {
      const note = page.replyPopoverInput()?.value.trim() ?? '';
      if (!note || !pending.length) return;
      noted.push({ captured: pending.pop(), note });
    }

    // sent: [{ captured, question }].
    function addRungs(sent) {
      // Named after the question you asked; if you sent the quote with no
      // question, after the highlighted text instead.
      const naming = (captured, question) =>
        question ? [question, 'question', { passage: captured.display }] : [captured.display, 'concept', captured.hints];
      const rungs = sent.map(({ captured, question }) => ({
        id: store.newId(),
        name: namer.quickName(...naming(captured, question)),
        question,
        anchor: captured,
        createdAt: Date.now(),
      }));
      app.change((record) => record.rungs.push(...rungs));
      for (const rung of rungs) {
        namer.name(...naming(rung.anchor, rung.question)).then((name) => {
          if (name === rung.name) return;
          app.change((record) => {
            const saved = record.rungs.find((r) => r.id === rung.id);
            if (saved && !saved.renamed) saved.name = name;
          });
        });
      }
    }

    return {
      onPointerDown,
      onSend,
      onPopoverSend,
      onPopoverAdd,
      forget: () => {
        pending = [];
        noted = [];
      },
    };
  }

  Cairn.createReplies = createReplies;
})();
