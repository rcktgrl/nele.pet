/**
 * pawprints.js
 *
 * The "Paw Prints" guestbook panel. Visitors can leave a short name and
 * message that gets stored on the arcade server (server/) and displayed to everyone.
 *
 * Features:
 * - Fetches the most recent entries (10 unless told otherwise) and renders them in the panel.
 * - Validates the name and message fields before submitting.
 * - Supports a "Name: message" pattern so visitors who put everything in the
 *   message box still get a proper name extracted.
 * - Escapes all user-supplied content before injecting it into the DOM to
 *   prevent XSS attacks.
 * - Prevents overlapping fetches if the panel is opened multiple times rapidly.
 */

const PAWPRINTS_URL = 'https://arcade.nele.pet/api/pawprints';

// ---------------------------------------------------------------------------
// Security: HTML escaping
// ---------------------------------------------------------------------------

/**
 * Replace HTML special characters in a string with their safe entity equivalents.
 * This prevents user-supplied content from being interpreted as markup.
 *
 * @param {string} value - The raw string to escape.
 * @returns {string} The escaped string safe for use in innerHTML.
 */
function escapeHTML(value) {
  const entityMap = {
    '&':  '&amp;',
    '<':  '&lt;',
    '>':  '&gt;',
    '"':  '&quot;',
    "'":  '&#39;',
  };

  return value.replace(/[&<>"']/g, (character) => entityMap[character] ?? character);
}

// ---------------------------------------------------------------------------
// Data helpers
// ---------------------------------------------------------------------------

/**
 * Ensure we always have both a distinct name and message from a raw paw print
 * record. If the visitor left the name field blank, we try to infer a name
 * from a "Name: message" pattern in the message field. If that also fails,
 * the entry is attributed to "Anonymous".
 *
 * @param {{ name?: string, message?: string }} pawPrint - Raw database record.
 * @returns {{ name: string, message: string }}
 */
function normalisePawPrint(pawPrint) {
  const rawMessage = pawPrint.message ?? '';

  // Happy path: an explicit name was provided.
  if (pawPrint.name && pawPrint.name.trim()) {
    return {
      name:    pawPrint.name.trim(),
      message: rawMessage.trim(),
    };
  }

  // Try to split "Name: message" from the message text.
  const colonIndex = rawMessage.indexOf(':');

  if (colonIndex > -1) {
    const possibleName    = rawMessage.slice(0, colonIndex).trim();
    const possibleMessage = rawMessage.slice(colonIndex + 1).trim();

    if (possibleName && possibleMessage) {
      return { name: possibleName, message: possibleMessage };
    }
  }

  // No name available — attribute to Anonymous.
  return { name: 'Anonymous', message: rawMessage.trim() };
}

// ---------------------------------------------------------------------------
// Main initialisation
// ---------------------------------------------------------------------------

/**
 * Mount the paw prints panel and return a cleanup function.
 *
 * @param {object}      options
 * @param {HTMLElement} options.nameInput       - Text input for the visitor's name.
 * @param {HTMLElement} options.messageInput    - Text input for the message.
 * @param {HTMLElement} options.submitButton    - The submit button.
 * @param {HTMLElement} options.feedbackElement - Paragraph for status/error text.
 * @param {HTMLElement} options.listElement     - Container where entries are rendered.
 * @param {HTMLElement} options.openButton      - Button that opens the panel.
 * @param {HTMLElement} options.closeButton     - Button that closes the panel.
 * @param {HTMLElement} options.panelElement    - The panel container element.
 * @param {number}      [options.limit]         - How many entries to show (the server gives 100 at most).
 * @param {(entry: { name: string, message: string, date: string, colour?: string }) => HTMLElement} [options.drawEntry]
 *   Draws one entry; without it an entry is a plain "name: message" box.
 * @param {() => string} [options.pickedColour] - The paw colour the visitor picked, sent along with the entry.
 * @param {boolean}     [options.openNow]       - Load the entries right away, for a page without an open button.
 * @returns {() => void} A cleanup function that removes all added listeners.
 */
export function initPawprints({
  nameInput,
  messageInput,
  submitButton,
  feedbackElement,
  listElement,
  openButton,
  closeButton,
  panelElement,
  limit = 10,
  drawEntry,
  pickedColour,
  openNow = false,
}) {
  // Both the list and panel are required for the feature to make sense.
  if (!listElement || !panelElement) {
    return () => {};
  }

  /** Prevents overlapping requests when the panel is toggled quickly. */
  let isFetching = false;

  // ---------------------------------------------------------------------------
  // Render helpers
  // ---------------------------------------------------------------------------

  /**
   * Replace the list contents with a single status paragraph.
   * Used for loading and error states.
   *
   * @param {string} message - Plain text to display.
   */
  function renderStatus(message) {
    listElement.innerHTML = `<p>${message}</p>`;
  }

  /**
   * Render a list of paw print records into the panel.
   * Each record is normalised and its content escaped before being inserted.
   *
   * @param {Array} pawPrints - Array of raw records from the server.
   */
  function renderPawPrints(pawPrints) {
    listElement.innerHTML = '';

    pawPrints.forEach((rawEntry) => {
      const { name, message } = normalisePawPrint(rawEntry);

      if (drawEntry) {
        listElement.appendChild(drawEntry({ name, message, date: rawEntry.created_at, colour: rawEntry.colour }));
        return;
      }

      const container     = document.createElement('div');
      container.className = 'textbox';
      container.innerHTML = `<p><strong>${escapeHTML(name)}</strong>: ${escapeHTML(message)}</p>`;

      listElement.appendChild(container);
    });
  }

  // ---------------------------------------------------------------------------
  // Data fetching
  // ---------------------------------------------------------------------------

  /**
   * Fetch the 10 most recent paw prints and render them.
   * Silently skips the request if a fetch is already in progress.
   */
  async function fetchPawPrints() {
    if (isFetching) {
      return;
    }

    isFetching = true;
    renderStatus('Fetching pawprints...');

    let entries;
    try {
      const response = await fetch(`${PAWPRINTS_URL}?limit=${limit}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      entries = (await response.json()).pawprints;
    } catch (error) {
      console.error('Error fetching pawprints:', error);
      renderStatus('Could not load paw prints.');
      return;
    } finally {
      isFetching = false;
    }

    if (entries.length === 0) {
      renderStatus('No paw prints yet.');
      return;
    }

    renderPawPrints(entries);
  }

  // ---------------------------------------------------------------------------
  // Panel open / close
  // ---------------------------------------------------------------------------

  /**
   * Open the paw prints panel and immediately start loading entries.
   */
  function openPanel() {
    panelElement.classList.add('open');

    if (openButton) {
      openButton.style.display = 'none';
    }

    fetchPawPrints();
  }

  /**
   * Close the paw prints panel and restore the open button.
   */
  function closePanel() {
    panelElement.classList.remove('open');

    if (openButton) {
      openButton.style.display = 'flex';
    }
  }

  // ---------------------------------------------------------------------------
  // Submission
  // ---------------------------------------------------------------------------

  /**
   * Validate the form fields and submit a new paw print.
   * Shows friendly feedback for validation failures, network errors, and success.
   */
  async function handleSubmit() {
    // Trim whitespace and cap length to keep entries tidy in the database.
    const name    = nameInput?.value.trim().slice(0, 50)  ?? '';
    const message = messageInput?.value.trim().slice(0, 100) ?? '';

    // Validate name.
    if (!name) {
      if (feedbackElement) {
        feedbackElement.textContent = 'Please add your name!';
      }
      return;
    }

    // Validate message.
    if (!message) {
      if (feedbackElement) {
        feedbackElement.textContent = 'Your paw print is empty!';
      }
      return;
    }

    if (feedbackElement) {
      feedbackElement.textContent = 'Sending your paw print…';
    }

    try {
      const response = await fetch(PAWPRINTS_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name, message, colour: pickedColour?.() }),
      });
      if (!response.ok) throw new Error((await response.json()).error);
    } catch (error) {
      console.error(error);

      if (feedbackElement) {
        feedbackElement.textContent = 'Something went wrong.';
      }
      return;
    }

    if (feedbackElement) {
      feedbackElement.textContent = 'Paw print submitted!';
    }

    // Clear the form fields after a successful submission.
    if (nameInput)    { nameInput.value    = ''; }
    if (messageInput) { messageInput.value = ''; }

    fetchPawPrints();
  }

  // ---------------------------------------------------------------------------
  // Bind listeners
  // ---------------------------------------------------------------------------

  openButton?.addEventListener('click', openPanel);
  closeButton?.addEventListener('click', closePanel);
  submitButton?.addEventListener('click', handleSubmit);

  if (openNow) {
    openPanel();
  }

  // ---------------------------------------------------------------------------
  // Cleanup
  // ---------------------------------------------------------------------------

  return () => {
    openButton?.removeEventListener('click', openPanel);
    closeButton?.removeEventListener('click', closePanel);
    submitButton?.removeEventListener('click', handleSubmit);
  };
}
