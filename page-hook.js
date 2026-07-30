(() => {
  "use strict";

  if (window.__SUPEREIGO_CFC_HOOK__) return;
  window.__SUPEREIGO_CFC_HOOK__ = true;

  const EVENT_NAME = "supereigo-cfc-response";
  const isCfc = (url) => /\.cfc(?:[/?#]|$)/i.test(String(url || ""));

  function publish(url, text, contentType, transport) {
    if (!isCfc(url) || typeof text !== "string") return;
    window.postMessage({
      source: "supereigo-answer-viewer",
      type: EVENT_NAME,
      payload: {
        url: String(url),
        text,
        contentType: String(contentType || ""),
        transport,
        receivedAt: Date.now()
      }
    }, location.origin);
  }

  const nativeFetch = window.fetch;
  if (typeof nativeFetch === "function") {
    window.fetch = async function (...args) {
      const response = await nativeFetch.apply(this, args);
      const requestUrl = response.url || args[0]?.url || args[0] || "";
      if (isCfc(requestUrl)) {
        response.clone().text()
          .then((text) => publish(
            requestUrl,
            text,
            response.headers.get("content-type"),
            "fetch"
          ))
          .catch(() => {});
      }
      return response;
    };
  }

  const nativeOpen = XMLHttpRequest.prototype.open;
  const nativeSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__supereigoCfcUrl = String(url || "");
    return nativeOpen.call(this, method, url, ...rest);
  };

  XMLHttpRequest.prototype.send = function (...args) {
    if (isCfc(this.__supereigoCfcUrl)) {
      this.addEventListener("load", () => {
        try {
          const type = this.responseType;
          if (type === "" || type === "text") {
            publish(
              this.responseURL || this.__supereigoCfcUrl,
              this.responseText,
              this.getResponseHeader("content-type"),
              "xhr"
            );
          } else if (type === "json") {
            publish(
              this.responseURL || this.__supereigoCfcUrl,
              JSON.stringify(this.response),
              this.getResponseHeader("content-type"),
              "xhr"
            );
          } else if (type === "document" && this.responseXML) {
            publish(
              this.responseURL || this.__supereigoCfcUrl,
              new XMLSerializer().serializeToString(this.responseXML),
              this.getResponseHeader("content-type"),
              "xhr"
            );
          } else if (type === "blob" && this.response instanceof Blob) {
            this.response.text().then((text) => publish(
              this.responseURL || this.__supereigoCfcUrl,
              text,
              this.getResponseHeader("content-type"),
              "xhr"
            )).catch(() => {});
          } else if (type === "arraybuffer" && this.response) {
            publish(
              this.responseURL || this.__supereigoCfcUrl,
              new TextDecoder("utf-8").decode(this.response),
              this.getResponseHeader("content-type"),
              "xhr"
            );
          }
        } catch (_) {}
      }, { once: true });
    }
    return nativeSend.apply(this, args);
  };
})();
