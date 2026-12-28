/**
 * Send the contact form without leaving the page. Without scripts the form
 * posts natively and comes back to /contact/?sent=1. The status texts are on
 * the status element, so they come from the same place as the rest.
 */
export function initContactForm() {
  const form = document.querySelector<HTMLFormElement>('[data-contact-form]');
  const status = document.querySelector<HTMLElement>('[data-form-status]');
  if (!form || !status) return;
  const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  const say = (which: 'sending' | 'sent' | 'error') => {
    status.textContent = status.dataset[which] ?? '';
  };

  if (new URLSearchParams(location.search).get('sent') === '1') say('sent');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    say('sending');
    if (submit) submit.disabled = true;
    try {
      const response = await fetch(form.action, {
        method: 'POST',
        body: new FormData(form),
        headers: { Accept: 'application/json' },
      });
      const reply = await response.json();
      if (!response.ok || !reply.success) return say('error');
      form.reset();
      say('sent');
    } catch {
      say('error');
    } finally {
      if (submit) submit.disabled = false;
    }
  });
}
