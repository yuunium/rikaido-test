(() => {
  "use strict";

  if (window.__PRACTICE_TYPER__) return;
  window.__PRACTICE_TYPER__ = true;

  const panel = document.createElement("section");
  panel.className = "pt-panel";
  panel.setAttribute("aria-label", "練習用自動タイパー");
  panel.innerHTML = `
    <div class="pt-header">
      <strong>練習用自動タイパー</strong>
      <button type="button" class="pt-close" title="閉じる">×</button>
    </div>
    <label class="pt-label">
      入力する文章
      <textarea class="pt-source" rows="3" placeholder="ここに文章を入力"></textarea>
    </label>
    <label class="pt-label">
      入力速度
      <span class="pt-speed-value">60 ms/文字</span>
      <input class="pt-speed" type="range" min="10" max="300" step="10" value="60">
    </label>
    <label class="pt-label">
      テスト入力欄
      <textarea class="pt-target" rows="4" placeholder="ここへ一文字ずつ入力されます"></textarea>
    </label>
    <div class="pt-actions">
      <button type="button" class="pt-start">自動タイプ開始</button>
      <button type="button" class="pt-stop" disabled>停止</button>
      <button type="button" class="pt-clear">消去</button>
    </div>
    <div class="pt-status" aria-live="polite">待機中</div>
  `;

  document.body.append(panel);

  const source = panel.querySelector(".pt-source");
  const target = panel.querySelector(".pt-target");
  const speed = panel.querySelector(".pt-speed");
  const speedValue = panel.querySelector(".pt-speed-value");
  const startButton = panel.querySelector(".pt-start");
  const stopButton = panel.querySelector(".pt-stop");
  const clearButton = panel.querySelector(".pt-clear");
  const closeButton = panel.querySelector(".pt-close");
  const status = panel.querySelector(".pt-status");

  let runToken = 0;

  const wait = (milliseconds) => new Promise((resolve) => {
    window.setTimeout(resolve, milliseconds);
  });

  speed.addEventListener("input", () => {
    speedValue.textContent = `${speed.value} ms/文字`;
  });

  startButton.addEventListener("click", async () => {
    const text = source.value;
    if (!text) {
      status.textContent = "入力する文章を指定してください";
      source.focus();
      return;
    }

    const token = ++runToken;
    startButton.disabled = true;
    stopButton.disabled = false;
    status.textContent = `入力中 0 / ${text.length}`;
    target.focus();

    for (let index = 0; index < text.length; index += 1) {
      if (token !== runToken) return;
      const start = target.selectionStart ?? target.value.length;
      const end = target.selectionEnd ?? start;
      target.setRangeText(text[index], start, end, "end");
      target.dispatchEvent(new InputEvent("input", {
        bubbles: true,
        inputType: "insertText",
        data: text[index]
      }));
      status.textContent = `入力中 ${index + 1} / ${text.length}`;
      await wait(Number(speed.value));
    }

    if (token === runToken) {
      startButton.disabled = false;
      stopButton.disabled = true;
      status.textContent = "入力完了";
    }
  });

  stopButton.addEventListener("click", () => {
    runToken += 1;
    startButton.disabled = false;
    stopButton.disabled = true;
    status.textContent = "停止しました";
  });

  clearButton.addEventListener("click", () => {
    runToken += 1;
    target.value = "";
    startButton.disabled = false;
    stopButton.disabled = true;
    status.textContent = "消去しました";
  });

  closeButton.addEventListener("click", () => {
    runToken += 1;
    panel.remove();
  });
})();
