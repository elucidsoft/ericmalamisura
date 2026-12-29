/**
 * Send the contact form without leaving the page. Without scripts the form
 * posts natively and comes back to /contact/#sent, which shows the notice by
 * itself. The status texts are on the elements, so they come from the same
 * place as the rest.
 */
export function initContactForm() {
  const form = document.querySelector<HTMLFormElement>('[data-contact-form]');
  const status = document.querySelector<HTMLElement>('[data-form-status]');
  const sent = document.getElementById('sent');
  if (!form || !status || !sent) return;
  const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  const fields = form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[required]');
  let sending = false;
  const say = (which: 'sending' | 'error' | '') => {
    status.textContent = which ? (status.dataset[which] ?? '') : '';
    // A failure below the fold would look like nothing happening.
    if (which === 'error') status.scrollIntoView({ block: 'nearest' });
  };

  // Before the browser checks the form, so that a field of spaces counts as empty.
  submit?.addEventListener('click', () => fields.forEach((field) => (field.value = field.value.trim())));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (sending) return;
    sending = true;
    sent.classList.remove('is-shown');
    say('sending');
    // Not `disabled`, which would throw the keyboard's focus away.
    submit?.setAttribute('aria-disabled', 'true');
    try {
      const response = await fetch(form.action, {
        method: 'POST',
        body: new FormData(form),
        headers: { Accept: 'application/json' },
        // A service that never answers is an error to tell, not a wait without end.
        signal: AbortSignal.timeout(20_000),
      });
      const reply = await response.json();
      if (!response.ok || !reply.success) return say('error');
      form.reset();
      say('');
      sent.classList.add('is-shown');
      sent.scrollIntoView({ block: 'nearest' });
      sent.focus({ preventScroll: true });
    } catch {
      say('error');
    } finally {
      sending = false;
      submit?.removeAttribute('aria-disabled');
    }
  });
}
