const contactForm = document.getElementById('contact-form');
const contactStatus = document.getElementById('contact-form-status');
const sendMessageButton = contactForm.querySelector('button[type="submit"]');
const sendError = 'We couldn’t send your message. Please try again or call us at 716.241.9856.';

contactForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (sendMessageButton.disabled) return;

    sendMessageButton.disabled = true;
    contactStatus.textContent = 'Sending your message…';

    try {
        const response = await fetch(contactForm.action, {
            method: 'POST',
            headers: { Accept: 'application/json' },
            body: new URLSearchParams(new FormData(contactForm)),
        });
        const result = await response.json();

        if (response.ok && result.ok && result.redirect === '/thank-you.html') {
            window.location.assign(result.redirect);
            return;
        }

        contactStatus.textContent = typeof result.message === 'string' ? result.message : sendError;
    } catch {
        contactStatus.textContent = sendError;
    }

    sendMessageButton.disabled = false;
});
