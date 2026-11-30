/* ==========================================================================
   SANTRONIC 90S — retro calculator logic
   Chained operations, decimals, keyboard support and error handling.
   ========================================================================== */

(function () {
  "use strict";

  var MAX_DIGITS = 12;          // significant digits kept in the result
  var MAX_ENTRY = 14;           // max characters typed in one entry

  var resultEl = document.getElementById("result");
  var exprEl = document.getElementById("expr");
  var errorFlag = document.getElementById("errorFlag");

  // ------------------------------------------------------------------------
  // State
  // ------------------------------------------------------------------------
  var state = {
    entry: "0",                 // number currently being typed (string)
    entryDirty: false,          // entry was edited since last evaluation
    pending: null,              // { value: number, op: string }
    error: false                // error latch: blocks input until C / CE
  };

  // ------------------------------------------------------------------------
  // Helpers
  // ------------------------------------------------------------------------

  function isError() {
    return state.error;
  }

  function setError() {
    state.error = true;
    state.entry = "0";
    state.entryDirty = false;
    state.pending = null;
    exprEl.textContent = "";
    render("Error");
    errorFlag.classList.add("on");
  }

  function clearErrorFlag() {
    errorFlag.classList.remove("on");
  }

  // Trim binary floating point noise (0.1 + 0.2 -> 0.30000000000000004).
  function round(n) {
    if (!isFinite(n)) return n;
    return parseFloat(n.toPrecision(MAX_DIGITS));
  }

  function format(n) {
    if (!isFinite(n)) return "Error";
    var s = String(round(n));
    if (s.replace(/[-.]|e[+-]?\d+/gi, "").length > MAX_DIGITS) {
      s = n.toExponential(6).replace(/\.?0+e/, "e");
    }
    return s;
  }

  function render(resultText) {
    resultEl.textContent = resultText;
  }

  function currentEntryValue() {
    return parseFloat(state.entry);
  }

  // ------------------------------------------------------------------------
  // Input handlers
  // ------------------------------------------------------------------------

  function inputDigit(ch) {
    if (isError()) return;
    if (!state.entryDirty) {
      // A fresh number after "=" or an operator press.
      state.entry = ch === "." ? "0." : ch;
      state.entryDirty = true;
    } else if (state.entry.length < MAX_ENTRY) {
      if (ch === "." && state.entry.indexOf(".") !== -1) return;
      state.entry += ch;
    }
    render(state.entry);
  }

  function inputPi() {
    if (isError()) return;
    state.entry = "3.14159265358979";
    state.entryDirty = true;
    render(state.entry);
  }

  function toggleSign() {
    if (isError()) return;
    if (currentEntryValue() === 0) return;
    state.entry = state.entry.charAt(0) === "-"
      ? state.entry.slice(1)
      : "-" + state.entry;
    render(state.entry);
  }

  function percent() {
    if (isError()) return;
    var v = round(currentEntryValue() / 100);
    state.entry = format(v);
    state.entryDirty = true;
    render(state.entry);
  }

  function squareRoot() {
    if (isError()) return;
    var v = currentEntryValue();
    if (v < 0) {
      setError();               // invalid operation: sqrt of a negative
      return;
    }
    state.entry = format(round(Math.sqrt(v)));
    state.entryDirty = true;
    render(state.entry);
  }

  // Apply the pending operation (if any) using `rhs` as right operand.
  function applyPending(rhs) {
    var p = state.pending;
    if (!p) return rhs;
    var out;
    switch (p.op) {
      case "+": out = p.value + rhs; break;
      case "-": out = p.value - rhs; break;
      case "*": out = p.value * rhs; break;
      case "/":
        if (rhs === 0) {       // invalid operation: division by zero
          setError();
          return NaN;
        }
        out = p.value / rhs;
        break;
      default: return rhs;
    }
    return round(out);
  }

  function finishExpression() {
    // Evaluate the whole chain, e.g. 2 + 3 * shown as "2 + 3 =" after "=".
    var rhs = currentEntryValue();
    var out = applyPending(rhs);
    if (isError()) return;      // setError() already latched
    state.pending = null;
    state.entry = format(out);
    state.entryDirty = false;
    render(state.entry);
  }

  function inputOperator(op) {
    if (isError()) return;
    var value = currentEntryValue();
    if (state.pending && state.entryDirty) {
      // Chain: "2 + 3 +" evaluates "2 + 3" before arming the new operator.
      var out = applyPending(value);
      if (isError()) return;
      state.pending = { value: out, op: op };
      state.entry = format(out);
    } else {
      // Fresh operator, or operator replacement ("5 +" then "*").
      state.pending = { value: value, op: op };
    }
    state.entryDirty = false;
    exprEl.textContent = state.entry + " " + op;
  }

  function equals() {
    if (isError() || !state.pending) return;
    exprEl.textContent = "";
    finishExpression();
  }

  // CE = clear entry / delete last digit (like backspace on the original).
  function clearEntry() {
    clearErrorFlag();
    if (state.error) {
      state.error = false;
      state.entry = "0";
      state.entryDirty = false;
      render("0");
      return;
    }
    if (state.entry.length > 1) {
      state.entry = state.entry.slice(0, -1);
      if (state.entry === "-" || state.entry === "") state.entry = "0";
    } else {
      state.entry = "0";
    }
    state.entryDirty = true;
    render(state.entry);
  }

  function clearAll() {
    clearErrorFlag();
    state.entry = "0";
    state.entryDirty = false;
    state.pending = null;
    state.error = false;
    exprEl.textContent = "";
    render("0");
  }

  // ------------------------------------------------------------------------
  // Wiring: clicks + keyboard
  // ------------------------------------------------------------------------

  function pressKey(keyEl) {
    if (!keyEl) return;
    keyEl.classList.add("pressed");
    window.setTimeout(function () {
      keyEl.classList.remove("pressed");
    }, 110);
    handleKey(keyEl);
  }

  function handleKey(keyEl) {
    if (keyEl.dataset.digit !== undefined) inputDigit(keyEl.dataset.digit);
    else if (keyEl.dataset.op !== undefined) inputOperator(keyEl.dataset.op);
    else switch (keyEl.dataset.action) {
      case "ce": clearEntry(); break;
      case "clear": clearAll(); break;
      case "percent": percent(); break;
      case "sqrt": squareRoot(); break;
      case "pi": inputPi(); break;
      case "sign": toggleSign(); break;
      case "equals": equals(); break;
    }
  }

  var keys = document.querySelectorAll(".key");
  for (var i = 0; i < keys.length; i++) {
    keys[i].addEventListener("click", function () {
      pressKey(this);
    });
  }

  function findKey(selector) {
    return document.querySelector(selector);
  }

  function pressedKeyFor(key) {
    if (/^[0-9.]$/.test(key)) {
      return findKey('[data-digit="' + key + '"]');
    }
    if (key === "+" || key === "-" || key === "*" || key === "/") {
      return findKey('[data-op="' + key + '"]');
    }
    if (key === "Enter" || key === "=") return findKey('[data-action="equals"]');
    if (key === "Backspace" || key === "Delete") return findKey('[data-action="ce"]');
    if (key === "Escape" || key.toLowerCase() === "c") return findKey('[data-action="clear"]');
    if (key === "%") return findKey('[data-action="percent"]');
    return null;
  }

  document.addEventListener("keydown", function (ev) {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    var k = ev.key;
    var handler = null;

    if (/^[0-9.]$/.test(k)) handler = function () { inputDigit(k); };
    else if (k === "+" || k === "-" || k === "*" || k === "/") {
      handler = function () { inputOperator(k); };
    }
    else if (k === "Enter" || k === "=") handler = equals;
    else if (k === "Backspace" || k === "Delete") handler = clearEntry;
    else if (k === "Escape" || k.toLowerCase() === "c") handler = clearAll;
    else if (k === "%") handler = percent;

    if (!handler) return;
    ev.preventDefault();
    handler();

    var visual = pressedKeyFor(k);
    if (visual) {
      visual.classList.add("pressed");
      window.setTimeout(function () {
        visual.classList.remove("pressed");
      }, 110);
    }
  });

  render("0");
}());
