// Showing someone which box to put right: a red edge, the message straight under that box, and
// the cursor in it. The message goes back to its usual place for anything not about one box.
const homes = new WeakMap<HTMLElement, Comment>();
let count = 0;

// Marks one box as wrong until something is typed in it.
export function mark(input: HTMLInputElement, focus = true) {
  input.setAttribute('aria-invalid', 'true');
  input.addEventListener('input', () => unmark(input), { once: true });
  if (focus) input.focus();
}
const unmark = (input: Element) => { input.removeAttribute('aria-invalid'); input.removeAttribute('aria-describedby'); };
export const clearMarks = (root: ParentNode) => root.querySelectorAll('[aria-invalid]').forEach(unmark);

// Shows `text` in the form's own message line; with `input`, under that box instead.
export function tellForm(msg: HTMLElement, text: string, input?: HTMLInputElement | null) {
  const form = msg.closest('form');
  if (!homes.has(msg)) { const at = document.createComment(''); msg.before(at); homes.set(msg, at); }
  if (form) clearMarks(form);
  if (input) {
    (input.closest('label') ?? input).after(msg);
    msg.id ||= `msg-${++count}`;
    mark(input);
    input.setAttribute('aria-describedby', msg.id);
  } else homes.get(msg)!.after(msg);
  msg.textContent = text;
  msg.hidden = !text;
}
