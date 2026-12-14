/* ReplyDesk popup chat widget — zero dependencies, no iframe, no cookies set on your site. */
(function () {
  var script = document.currentScript;
  if (!script) return;
  var chatUrl = script.getAttribute("data-replydesk-chat");
  if (!chatUrl) return;
  var label = script.getAttribute("data-label") || "Chat with us";
  var color = script.getAttribute("data-color") || "#1E5B4F";

  function openChat(event) {
    if (event) event.preventDefault();
    var width = 440;
    var height = 720;
    var left = Math.max(0, (window.screen.width - width) / 2 + (window.screenX || 0));
    var top = Math.max(0, (window.screen.height - height) / 2 + (window.screenY || 0));
    var features = "width=" + width + ",height=" + height + ",left=" + Math.round(left) + ",top=" + Math.round(top) + ",resizable=yes,scrollbars=yes";
    var popup = window.open(chatUrl, "replydesk-chat", features);
    if (!popup || popup.closed || typeof popup.closed === "undefined") {
      window.open(chatUrl, "_blank", "noopener");
    } else {
      popup.focus();
    }
  }

  function mount() {
    if (document.getElementById("replydesk-chat-launcher")) return;
    var btn = document.createElement("button");
    btn.id = "replydesk-chat-launcher";
    btn.type = "button";
    btn.setAttribute("aria-label", label);
    btn.style.cssText = [
      "position:fixed",
      "right:20px",
      "bottom:20px",
      "z-index:2147483000",
      "display:inline-flex",
      "align-items:center",
      "gap:9px",
      "padding:13px 18px 13px 15px",
      "border:0",
      "border-radius:999px",
      "background:" + color,
      "color:#fffdf8",
      "font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif",
      "font-size:14px",
      "font-weight:650",
      "line-height:1",
      "letter-spacing:-0.01em",
      "box-shadow:0 14px 34px rgba(11,31,26,.28),0 2px 6px rgba(11,31,26,.18)",
      "cursor:pointer",
      "transition:transform .18s ease, box-shadow .18s ease",
    ].join(";");
    btn.innerHTML =
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg><span>' +
      label.replace(/</g, "&lt;") +
      "</span>";
    btn.addEventListener("mouseenter", function () {
      btn.style.transform = "translateY(-2px)";
      btn.style.boxShadow = "0 18px 40px rgba(11,31,26,.34),0 3px 8px rgba(11,31,26,.2)";
    });
    btn.addEventListener("mouseleave", function () {
      btn.style.transform = "translateY(0)";
      btn.style.boxShadow = "0 14px 34px rgba(11,31,26,.28),0 2px 6px rgba(11,31,26,.18)";
    });
    btn.addEventListener("click", openChat);
    document.body.appendChild(btn);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();
})();
