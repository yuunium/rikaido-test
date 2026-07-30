(() => {
  "use strict";

  const SOURCE = "supereigo-answer-viewer";
  const EVENT_NAME = "supereigo-cfc-response";
  const records = [];
  let panel;
  let list;
  let status;
  let currentBox;
  let currentFingerprint = "";
  const PANEL_BOUNDS_KEY = "supereigo-answer-viewer-panel-bounds-v1";

  const QUESTION_KEYS = [
    "question", "questiontext", "question_text", "mondai", "problem",
    "prompt", "sentence", "qtext", "body", "stem", "content"
  ];
  const ANSWER_KEYS = [
    "answer", "answer_no", "answerno", "correct", "correctanswer",
    "correct_answer", "rightanswer", "right_answer", "seikai", "ans", "key"
  ];
  const CHOICE_CONTAINER_KEYS = [
    "choices", "choice", "options", "option", "answers", "alternatives",
    "sentakushi", "items"
  ];
  const CHOICE_KEYS = [
    "choice1", "choice2", "choice3", "choice4", "choice5", "choice6",
    "option1", "option2", "option3", "option4", "option5", "option6",
    "answer1", "answer2", "answer3", "answer4", "answer5", "answer6",
    "select1", "select2", "select3", "select4", "select5", "select6",
    "s1", "s2", "s3", "s4", "s5", "s6"
  ];

  const clean = (value) => String(value ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, "\"")
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();

  function lowerObject(value) {
    const result = {};
    if (!value || typeof value !== "object") return result;
    for (const [key, item] of Object.entries(value)) {
      result[String(key).toLowerCase()] = item;
    }
    return result;
  }

  function firstValue(object, keys) {
    for (const key of keys) {
      if (object[key] !== undefined && object[key] !== null && object[key] !== "") {
        return object[key];
      }
    }
    return undefined;
  }

  function choiceText(value) {
    if (value == null) return "";
    if (typeof value !== "object") return clean(value);
    const object = lowerObject(value);
    return clean(firstValue(object, [
      "text", "label", "value", "body", "content", "choice", "option",
      "answer", "#text", "_text"
    ]));
  }

  function normalizeQuestion(candidate, index) {
    if (!candidate || typeof candidate !== "object") return null;
    const object = lowerObject(candidate);
    const question = clean(firstValue(object, QUESTION_KEYS));
    let choices = [];

    const container = firstValue(object, CHOICE_CONTAINER_KEYS);
    if (Array.isArray(container)) {
      choices = container.map(choiceText).filter(Boolean);
    } else if (container && typeof container === "object") {
      choices = Object.values(container).map(choiceText).filter(Boolean);
    } else if (typeof container === "string" && /[|,\t]/.test(container)) {
      choices = container.split(/\s*(?:\||\t)\s*/).map(clean).filter(Boolean);
    }

    if (!choices.length) {
      choices = CHOICE_KEYS.map((key) => choiceText(object[key])).filter(Boolean);
    }

    let answer = firstValue(object, ANSWER_KEYS);
    if (answer && typeof answer === "object") {
      answer = firstValue(lowerObject(answer), ["number", "no", "index", "id", "value", "text"]);
    }
    answer = clean(answer);

    if (!question && !choices.length && !answer) return null;

    const numeric = Number.parseInt(answer, 10);
    const answerText = Number.isFinite(numeric) && choices[numeric - 1]
      ? choices[numeric - 1]
      : "";

    return {
      number: index + 1,
      question: question || "（問題文を特定できませんでした）",
      choices,
      answer: answer || "不明",
      answerText
    };
  }

  function collectObjects(value, result = [], depth = 0) {
    if (!value || typeof value !== "object" || depth > 8) return result;
    if (Array.isArray(value)) {
      for (const item of value) collectObjects(item, result, depth + 1);
      return result;
    }
    const object = lowerObject(value);
    const keys = Object.keys(object);
    const looksLikeQuestion =
      keys.some((key) => QUESTION_KEYS.includes(key)) ||
      keys.some((key) => ANSWER_KEYS.includes(key)) ||
      keys.some((key) => CHOICE_KEYS.includes(key));
    if (looksLikeQuestion) result.push(value);
    for (const item of Object.values(value)) collectObjects(item, result, depth + 1);
    return result;
  }

  function xmlToObject(element) {
    const result = {};
    for (const attr of element.attributes || []) result[attr.name] = attr.value;
    const children = Array.from(element.children || []);
    if (!children.length) return element.textContent?.trim() || result;
    for (const child of children) {
      const value = xmlToObject(child);
      if (result[child.tagName] === undefined) result[child.tagName] = value;
      else if (Array.isArray(result[child.tagName])) result[child.tagName].push(value);
      else result[child.tagName] = [result[child.tagName], value];
    }
    return result;
  }

  function parseSupereigoXml(xml) {
    if (xml.querySelector("parsererror")) return [];
    const questionNodes = Array.from(xml.querySelectorAll("question"));
    if (!questionNodes.length) return [];

    return questionNodes.map((node, index) => {
      const questionText = clean(node.querySelector(":scope > questionText")?.textContent);
      const direction = clean(node.querySelector(":scope > direction")?.textContent);
      const type = node.getAttribute("type") || "";
      const choices = Array.from(node.querySelectorAll(":scope > choices > choice"))
        .map((choice) => ({
          no: clean(choice.getAttribute("no")),
          text: clean(choice.textContent)
        }))
        .filter((choice) => choice.text);

      const answerNumber = clean(node.querySelector(":scope > answers > answer")?.textContent);
      const answerChoice = choices.find((choice) => choice.no === answerNumber);

      let answer = answerNumber;
      let answerText = answerChoice?.text || "";

      if (!answer && /^sorting/i.test(type)) {
        const bracket = questionText.match(/\[([^\]]+)\]/);
        if (bracket) {
          answerText = bracket[1]
            .split("/")
            .map((part) => clean(part))
            .filter(Boolean)
            .join(" ");
          answer = "正しい語順";
        }
      }

      return {
        number: index + 1,
        question: questionText || "（問題文を特定できませんでした）",
        direction,
        type,
        choices: choices.map((choice) => choice.text),
        choiceNumbers: choices.map((choice) => choice.no),
        answer: answer || "不明",
        answerText
      };
    });
  }

  function parsePayload(text) {
    const trimmed = text.replace(/^\uFEFF/, "").trim();
    const parsedRoots = [];

    try {
      parsedRoots.push(JSON.parse(trimmed));
    } catch (_) {
      const start = Math.min(
        ...["{", "["].map((char) => {
          const at = trimmed.indexOf(char);
          return at < 0 ? Number.POSITIVE_INFINITY : at;
        })
      );
      if (Number.isFinite(start)) {
        try { parsedRoots.push(JSON.parse(trimmed.slice(start))); } catch (_) {}
      }
    }

    if (trimmed.startsWith("<")) {
      const xml = new DOMParser().parseFromString(trimmed, "application/xml");
      if (!xml.querySelector("parsererror") && xml.documentElement) {
        const supereigoQuestions = parseSupereigoXml(xml);
        if (supereigoQuestions.length) return supereigoQuestions;
        parsedRoots.push(xmlToObject(xml.documentElement));
      }
    }

    if (!parsedRoots.length && /[=&]/.test(trimmed)) {
      try {
        const params = new URLSearchParams(trimmed);
        const object = {};
        for (const [key, value] of params) object[key] = value;
        if (Object.keys(object).length) parsedRoots.push(object);
      } catch (_) {}
    }

    const candidates = parsedRoots.flatMap((root) => collectObjects(root));
    const seen = new Set();
    return candidates
      .map((candidate, index) => normalizeQuestion(candidate, index))
      .filter(Boolean)
      .filter((item) => {
        const fingerprint = JSON.stringify([item.question, item.choices, item.answer]);
        if (seen.has(fingerprint)) return false;
        seen.add(fingerprint);
        return true;
      })
      .map((item, index) => ({ ...item, number: index + 1 }));
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function isEditableElement(element) {
    return !!element && (
      element.tagName === "INPUT" ||
      element.tagName === "TEXTAREA" ||
      element.isContentEditable ||
      element.getAttribute?.("contenteditable") === ""
    );
  }

  function findTypingTarget() {
    const active = document.activeElement;
    if (isEditableElement(active) && !active.closest(".sev-panel")) return active;

    const candidates = Array.from(document.querySelectorAll(
      "input:not([type='hidden']):not([disabled]), textarea:not([disabled]), [contenteditable=''], [contenteditable='true'], [contenteditable='plaintext-only'], [role='textbox']"
    ));

    return candidates.find((element) => {
      if (element.closest(".sev-panel") || element.disabled) return false;
      const rect = element.getBoundingClientRect();
      return Number.isFinite(rect.width) && Number.isFinite(rect.height) && rect.width > 0 && rect.height > 0;
    }) || null;
  }

  function typeIntoPage(text, preferredTarget = null) {
    if (!text) return false;

    const target = findTypingTarget();
    const active = document.activeElement;
    const safeActive = active && !active.closest?.(".sev-panel") ? active : null;
    const fallbackTarget =
      target ||
      preferredTarget ||
      safeActive ||
      document.body ||
      document.documentElement;
    if (!fallbackTarget) return false;

    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) {
      target.focus();
      const start = target.selectionStart ?? target.value.length;
      const end = target.selectionEnd ?? start;
      target.setRangeText(text, start, end, "end");
      target.dispatchEvent(new InputEvent("input", {
        bubbles: true,
        inputType: "insertText",
        data: text
      }));
      return true;
    }

    if (target && target.isContentEditable) {
      target.focus();
      const selection = window.getSelection();
      if (selection && selection.rangeCount) {
        const range = selection.getRangeAt(0);
        range.deleteContents();
        range.insertNode(document.createTextNode(text));
        range.setStartAfter(range.endContainer);
        selection.removeAllRanges();
        selection.addRange(range);
        target.dispatchEvent(new Event("input", { bubbles: true }));
        return true;
      }
    }

    fallbackTarget.focus?.();
    for (const char of String(text)) {
      fallbackTarget.dispatchEvent(new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key: char,
        code: `Key${char.toUpperCase()}`
      }));
      fallbackTarget.dispatchEvent(new KeyboardEvent("keypress", {
        bubbles: true,
        cancelable: true,
        key: char,
        code: `Key${char.toUpperCase()}`
      }));
      fallbackTarget.dispatchEvent(new KeyboardEvent("keyup", {
        bubbles: true,
        cancelable: true,
        key: char,
        code: `Key${char.toUpperCase()}`
      }));
    }

    return true;
  }

  function clickQuestionOnPage(questionText) {
    const question = normalizedForMatch(questionText);
    if (!question) return null;

    const candidates = Array.from(document.body?.querySelectorAll("*") || [])
      .filter((element) => {
        if (element.closest(".sev-panel")) return false;
        const rect = element.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return false;
        const text = normalizedForMatch(element.innerText || element.textContent);
        return text === question || text.includes(question);
      })
      .sort((left, right) => {
        const leftText = normalizedForMatch(left.innerText || left.textContent);
        const rightText = normalizedForMatch(right.innerText || right.textContent);
        const leftExact = leftText === question ? 0 : 1;
        const rightExact = rightText === question ? 0 : 1;
        return leftExact - rightExact || leftText.length - rightText.length;
      });

    const target = candidates[0];
    if (!target) return null;

    target.dispatchEvent(new MouseEvent("mousedown", {
      bubbles: true,
      cancelable: true,
      view: window
    }));
    target.dispatchEvent(new MouseEvent("mouseup", {
      bubbles: true,
      cancelable: true,
      view: window
    }));
    target.click();
    return target;
  }

  function attachTypingButton(button, text, questionText) {
    let isActive = false;

    const clearActive = () => {
      isActive = false;
      button.classList.remove("sev-type-button-active", "sev-type-button-hover");
    };

    const runTyping = (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (isActive) return;
      isActive = true;
      button.classList.add("sev-type-button-active");
      const questionTarget = clickQuestionOnPage(questionText);
      if (typeIntoPage(text, questionTarget)) {
        status.textContent = `「${text}」を入力イベントに変換しました`;
      } else {
        status.textContent = "入力を実行できませんでした";
      }
    };

    button.addEventListener("mousedown", (event) => {
      if (event.button !== 0) return;
      runTyping(event);
    });
    button.addEventListener("mouseup", (event) => {
      runTyping(event);
      clearActive();
    });
    button.addEventListener("click", (event) => {
      if (!isActive) {
        runTyping(event);
      }
      clearActive();
    });
    button.addEventListener("mouseover", () => {
      button.classList.add("sev-type-button-hover");
    });
    button.addEventListener("mouseleave", () => {
      clearActive();
    });
  }

  function defaultPanelBounds() {
    return {
      left: Math.max(12, window.innerWidth - Math.min(430, window.innerWidth - 24) - 12),
      top: 12,
      width: Math.min(430, window.innerWidth - 24),
      height: Math.min(720, window.innerHeight - 24)
    };
  }

  function clampPanelBounds(bounds) {
    const minWidth = Math.min(280, Math.max(220, window.innerWidth - 24));
    const minHeight = Math.min(180, Math.max(120, window.innerHeight - 24));
    const width = Math.min(
      Math.max(Number(bounds.width) || minWidth, minWidth),
      Math.max(minWidth, window.innerWidth - 12)
    );
    const height = Math.min(
      Math.max(Number(bounds.height) || minHeight, minHeight),
      Math.max(minHeight, window.innerHeight - 12)
    );
    return {
      left: Math.min(
        Math.max(Number(bounds.left) || 0, 0),
        Math.max(0, window.innerWidth - width)
      ),
      top: Math.min(
        Math.max(Number(bounds.top) || 0, 0),
        Math.max(0, window.innerHeight - Math.min(height, 52))
      ),
      width,
      height
    };
  }

  function readPanelBounds() {
    try {
      const saved = JSON.parse(localStorage.getItem(PANEL_BOUNDS_KEY));
      if (saved && typeof saved === "object") return clampPanelBounds(saved);
    } catch (_) {}
    return clampPanelBounds(defaultPanelBounds());
  }

  function applyPanelBounds(bounds, save = false) {
    const next = clampPanelBounds(bounds);
    panel.style.left = `${next.left}px`;
    panel.style.top = `${next.top}px`;
    panel.style.right = "auto";
    panel.style.width = `${next.width}px`;
    panel.style.height = `${next.height}px`;
    panel.style.maxHeight = "none";
    if (save) {
      try { localStorage.setItem(PANEL_BOUNDS_KEY, JSON.stringify(next)); } catch (_) {}
    }
  }

  function installPanelMovement(header) {
    let drag = null;

    header.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || event.target.closest(".sev-controls")) return;
      const rect = panel.getBoundingClientRect();
      drag = {
        pointerId: event.pointerId,
        offsetX: event.clientX - rect.left,
        offsetY: event.clientY - rect.top
      };
      header.setPointerCapture(event.pointerId);
      panel.classList.add("sev-dragging");
      event.preventDefault();
    });

    header.addEventListener("pointermove", (event) => {
      if (!drag || drag.pointerId !== event.pointerId) return;
      const rect = panel.getBoundingClientRect();
      applyPanelBounds({
        left: event.clientX - drag.offsetX,
        top: event.clientY - drag.offsetY,
        width: rect.width,
        height: rect.height
      });
    });

    const finishDrag = (event) => {
      if (!drag || drag.pointerId !== event.pointerId) return;
      drag = null;
      panel.classList.remove("sev-dragging");
      const rect = panel.getBoundingClientRect();
      applyPanelBounds(rect, true);
    };
    header.addEventListener("pointerup", finishDrag);
    header.addEventListener("pointercancel", finishDrag);

    let resizeSaveTimer;
    new ResizeObserver(() => {
      if (
        !panel ||
        panel.classList.contains("sev-dragging") ||
        panel.classList.contains("sev-collapsed")
      ) return;
      clearTimeout(resizeSaveTimer);
      resizeSaveTimer = setTimeout(() => {
        const rect = panel.getBoundingClientRect();
        applyPanelBounds(rect, true);
      }, 180);
    }).observe(panel);

    window.addEventListener("resize", () => {
      const rect = panel.getBoundingClientRect();
      applyPanelBounds(rect, true);
    });
  }

  function ensurePanel() {
    if (panel) return;
    panel = el("aside", "sev-panel");
    panel.setAttribute("aria-label", "CFC 問題・解答ビューア");

    const header = el("div", "sev-header");
    const title = el("strong", "", "問題・解答ビューア");
    status = el("span", "sev-status", "CFC受信待ち");
    const controls = el("div", "sev-controls");
    const clearButton = el("button", "", "消去");
    const resetButton = el("button", "", "↺");
    const closeButton = el("button", "", "−");
    clearButton.type = resetButton.type = closeButton.type = "button";
    resetButton.title = "位置とサイズを初期状態に戻す";
    closeButton.title = "最小化";
    clearButton.addEventListener("click", () => {
      records.length = 0;
      currentFingerprint = "";
      currentBox.className = "sev-current sev-current-empty";
      currentBox.replaceChildren(
        el("div", "sev-current-label", "現在の問題"),
        el("div", "sev-current-message", "問題データの受信後、自動で現在位置を判定します。")
      );
      list.replaceChildren(el("div", "sev-empty", "CFCレスポンスを待っています。問題ページを開くか再読み込みしてください。"));
      status.textContent = "CFC受信待ち";
    });
    resetButton.addEventListener("click", () => {
      try { localStorage.removeItem(PANEL_BOUNDS_KEY); } catch (_) {}
      applyPanelBounds(defaultPanelBounds(), true);
    });
    closeButton.addEventListener("click", () => {
      const willCollapse = !panel.classList.contains("sev-collapsed");
      if (willCollapse) {
        const rect = panel.getBoundingClientRect();
        applyPanelBounds(rect, true);
        panel.classList.add("sev-collapsed");
        closeButton.textContent = "+";
        closeButton.title = "元のサイズに戻す";
      } else {
        panel.classList.remove("sev-collapsed");
        applyPanelBounds(readPanelBounds());
        closeButton.textContent = "−";
        closeButton.title = "最小化";
      }
    });
    controls.append(clearButton, resetButton, closeButton);
    header.append(title, status, controls);

    currentBox = el("section", "sev-current sev-current-empty");
    currentBox.append(
      el("div", "sev-current-label", "現在の問題"),
      el("div", "sev-current-message", "問題データの受信後、自動で現在位置を判定します。")
    );

    list = el("div", "sev-list");
    list.append(el("div", "sev-empty", "CFCレスポンスを待っています。問題ページを開くか再読み込みしてください。"));
    panel.append(header, currentBox, list);
    (document.body || document.documentElement).append(panel);
    applyPanelBounds(readPanelBounds());
    installPanelMovement(header);
  }

  function normalizedForMatch(value) {
    return clean(value)
      .toLowerCase()
      .replace(/[-–—―‐]+/g, " ")
      .replace(/[()[\]{}「」『』"'“”‘’.,!?！？、。:：;/]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function pageTextWithoutViewer() {
    if (!document.body) return "";
    const bodyText = document.body.innerText || "";
    const viewerText = panel?.innerText || "";
    return normalizedForMatch(viewerText ? bodyText.replace(viewerText, "") : bodyText);
  }

  function matchScore(question, pageText) {
    const full = normalizedForMatch(question.question);
    if (!full || full.startsWith("問題文を特定")) return 0;
    if (pageText.includes(full)) return 10000 + full.length;

    const rawSegments = question.question
      .split(/\n+|\[[^\]]*\]/)
      .map(normalizedForMatch)
      .filter((segment) => segment.length >= 12);
    let score = 0;
    for (const segment of rawSegments) {
      if (pageText.includes(segment)) score += 500 + segment.length;
    }

    const tokens = full
      .split(" ")
      .filter((token) => token.length >= 3);
    const unique = [...new Set(tokens)];
    if (unique.length) {
      const hits = unique.filter((token) => pageText.includes(token)).length;
      score += Math.round((hits / unique.length) * 100);
    }
    return score;
  }

  function renderCurrentQuestion(question) {
    ensurePanel();
    const fingerprint = JSON.stringify([
      question.question,
      question.answer,
      question.answerText
    ]);
    if (fingerprint === currentFingerprint) return;
    currentFingerprint = fingerprint;
    currentBox.className = "sev-current";
    currentBox.replaceChildren();
    currentBox.append(
      el("div", "sev-current-label", "現在の問題"),
      el("div", "sev-current-question", question.question)
    );

    if (question.choices.length) {
      const choices = el("div", "sev-current-choices");
      for (let index = 0; index < question.choices.length; index += 1) {
        const number = question.choiceNumbers?.[index] || String(index + 1);
        const choice = el("div", "sev-current-choice", `${number}. ${question.choices[index]}`);
        if (
          number === question.answer ||
          question.choices[index] === question.answerText
        ) {
          choice.classList.add("sev-current-correct");
        }
        choices.append(choice);
      }
      currentBox.append(choices);
    }

    const answerText = `${question.answer}${question.answerText ? ` — ${question.answerText}` : ""}`;
    const answerRow = el("div", "sev-answer-row");
    const answer = el("div", "sev-answer", `正解: ${answerText}`);
    const typeButton = el("button", "sev-type-button", "入力");
    typeButton.type = "button";
    typeButton.title = `${question.answerText || question.answer} を入力`;
    attachTypingButton(
      typeButton,
      question.answerText || question.answer,
      question.question
    );
    answerRow.append(answer, typeButton);
    currentBox.append(answerRow);
  }

  function updateCurrentQuestion() {
    if (!panel || !records.length || !document.body) return;
    const pageText = pageTextWithoutViewer();
    if (!pageText) return;
    const questions = records.flatMap((record) => record.questions);
    let bestQuestion = null;
    let bestScore = 0;
    for (const question of questions) {
      const score = matchScore(question, pageText);
      if (score > bestScore) {
        bestScore = score;
        bestQuestion = question;
      }
    }
    if (bestQuestion && bestScore >= 80) renderCurrentQuestion(bestQuestion);
  }

  function renderRecord(record) {
    ensurePanel();
    list.querySelector(".sev-empty")?.remove();
    const section = el("section", "sev-response");
    const meta = el("details", "sev-meta");
    const summary = el("summary", "", `${record.questions.length}件を検出・${new Date(record.receivedAt).toLocaleTimeString()}`);
    const url = el("div", "sev-url", record.url);
    meta.append(summary, url);

    if (!record.questions.length) {
      const warning = el("div", "sev-warning", "問題形式を自動判定できませんでした。下の受信原文を確認してください。");
      const raw = el("details", "sev-raw");
      raw.append(el("summary", "", "受信原文を表示"), el("pre", "", record.text.slice(0, 100000)));
      section.append(meta, warning, raw);
    } else {
      section.append(meta);
      for (const question of record.questions) {
        const card = el("article", "sev-card");
        card.append(el("div", "sev-question", `Q${question.number}. ${question.question}`));
        if (question.choices.length) {
          const choices = el("ol", "sev-choices");
          for (let index = 0; index < question.choices.length; index += 1) {
            const number = question.choiceNumbers?.[index];
            const label = number ? `${number}. ${question.choices[index]}` : question.choices[index];
            const item = el("li", "", label);
            if (
              question.answer !== "不明" &&
              (
                number === question.answer ||
                question.choices[index] === question.answerText
              )
            ) {
              item.classList.add("sev-correct-choice");
            }
            choices.append(item);
          }
          card.append(choices);
        }
        const answerText = `${question.answer}${question.answerText ? ` — ${question.answerText}` : ""}`;
        const answerRow = el("div", "sev-answer-row");
        const answer = el("div", "sev-answer", `解答: ${answerText}`);
        const typeButton = el("button", "sev-type-button", "入力");
        typeButton.type = "button";
        typeButton.title = `${question.answerText || question.answer} を入力`;
        attachTypingButton(
          typeButton,
          question.answerText || question.answer,
          question.question
        );
        answerRow.append(answer, typeButton);
        card.append(answerRow);
        section.append(card);
      }
      const raw = el("details", "sev-raw");
      raw.append(el("summary", "", "受信原文"), el("pre", "", record.text.slice(0, 100000)));
      section.append(raw);
    }

    list.prepend(section);
    status.textContent = `${records.length}レスポンス受信`;
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== location.origin) return;
    const data = event.data;
    if (!data || data.source !== SOURCE || data.type !== EVENT_NAME) return;
    const payload = data.payload;
    if (!payload || typeof payload.text !== "string") return;
    const record = {
      ...payload,
      questions: parsePayload(payload.text)
    };
    if (
      !record.questions.length &&
      /^\s*\{\s*"success"\s*:\s*true\b/i.test(payload.text)
    ) {
      return;
    }
    records.push(record);
    renderRecord(record);
    updateCurrentQuestion();
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", ensurePanel, { once: true });
  } else {
    ensurePanel();
  }

  window.setInterval(updateCurrentQuestion, 750);
})();
