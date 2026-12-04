const THANK_YOU_PAGE = '/thank-you.html';
const MAX_BODY_BYTES = 72 * 1024;
const INBOX = 'rob@clickmediaandmarketing.com';
const SEND_ERROR = 'We couldn’t send your message. Please try again in a moment.';

// Match a single email address so visitors cannot add other mail headers or addresses.
const EMAIL_ADDRESS = /^[a-z0-9!#$%&'*+\/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+\/=?^_`{|}~-]+)*@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

export async function onRequestPost({ request, env }) {
    const wantsJSON = request.headers.get('Accept')?.includes('application/json');
    const origin = request.headers.get('Origin');
    if (origin && origin !== new URL(request.url).origin) {
        return respond(wantsJSON, 403, 'Please submit your message from the contact page.');
    }

    const contentType = request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
    if (contentType !== 'application/x-www-form-urlencoded' || !request.body) {
        return respond(wantsJSON, 415, 'Please submit your message from the contact page.');
    }

    let form;
    try {
        form = await readForm(request);
    } catch {
        return respond(wantsJSON, 400, 'We couldn’t read your message. Please try again.');
    }
    if (!form) {
        return respond(wantsJSON, 413, 'Your submission is too long. Please shorten your message and try again.');
    }

    if (form.get('company_website_confirm')) {
        return respond(wantsJSON, 200);
    }

    const name = form.get('name')?.trim();
    const email = form.get('email')?.trim();
    const phone = form.get('phone')?.trim();
    const website = form.get('website')?.trim() || '';
    const message = form.get('message')?.trim();

    if (!name || !phone || !message) {
        return respond(wantsJSON, 400, 'Please enter your name, phone number, and message.');
    }
    if (!email || email.length > 254 || email.indexOf('@') > 64 || !EMAIL_ADDRESS.test(email)) {
        return respond(wantsJSON, 400, 'Please enter a valid email address.');
    }
    if (name.length > 120 || phone.length > 50 || message.length > 5000) {
        return respond(wantsJSON, 400, 'Your name, phone number, or message is too long.');
    }
    if (website && (website.length > 2048 || !isWebsite(website))) {
        return respond(wantsJSON, 400, 'Please enter a valid website address starting with http:// or https://.');
    }

    const apiKey = env.RESEND_API_KEY?.trim();
    const sender = env.CONTACT_FROM_EMAIL?.trim();
    if (!apiKey || !sender) {
        console.error('Contact form email is not configured.');
        return respond(wantsJSON, 503, SEND_ERROR);
    }

    try {
        const delivery = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${apiKey}`,
                'Content-Type': 'application/json',
            },
            redirect: 'error',
            signal: AbortSignal.timeout(10_000),
            body: JSON.stringify({
                from: sender,
                to: [INBOX],
                reply_to: email,
                subject: 'New Contact Request from Click Media Website!',
                text: [
                    `Name: ${name}`,
                    `Email: ${email}`,
                    `Phone: ${phone}`,
                    `Website: ${website || 'Not provided'}`,
                    '',
                    message,
                ].join('\n'),
            }),
        });
        if (!delivery.ok) {
            console.error(`Resend rejected a contact submission (${delivery.status}).`);
            return respond(wantsJSON, 502, SEND_ERROR);
        }
        const { id } = await delivery.json();
        if (!id) {
            console.error('Resend did not return an email ID.');
            return respond(wantsJSON, 502, SEND_ERROR);
        }
    } catch {
        console.error('Contact form email request failed.');
        return respond(wantsJSON, 502, SEND_ERROR);
    }

    return respond(wantsJSON, 200);
}

async function readForm(request) {
    const reader = request.body.getReader();
    const decoder = new TextDecoder();
    let size = 0;
    let body = '';
    try {
        for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > MAX_BODY_BYTES) {
                await reader.cancel();
                return null;
            }
            body += decoder.decode(value, { stream: true });
        }
        return new URLSearchParams(body + decoder.decode());
    } finally {
        reader.releaseLock();
    }
}

function isWebsite(value) {
    try {
        const url = new URL(value);
        return /^https?:\/\//i.test(value) && Boolean(url.hostname);
    } catch {
        return false;
    }
}

function respond(wantsJSON, status, message) {
    const headers = { 'Cache-Control': 'no-store' };
    if (wantsJSON) {
        const body = message ? { ok: false, message } : { ok: true, redirect: THANK_YOU_PAGE };
        return Response.json(body, { status, headers });
    }
    if (!message) {
        return new Response(null, { status: 303, headers: { ...headers, Location: THANK_YOU_PAGE } });
    }

    return new Response(`<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Contact form | Click Media &amp; Marketing</title>
<main>
  <h1>Your message wasn’t sent</h1>
  <p>${message}</p>
  <p>Use your browser’s Back button to return to the form or <a href="/contact">open the contact page</a>.</p>
</main>
</html>`, { status, headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8' } });
}
