const nodemailer = require('nodemailer');

// SMTP_URL is a mail server address, or "print" to show emails in the backend window while developing.
// Printing has to be asked for and never happens on a live server, because emails contain reset codes.
function emailAvailable() {
  const { SMTP_URL, MAIL_FROM, NODE_ENV } = process.env;
  return SMTP_URL === 'print' ? NODE_ENV !== 'production' : Boolean(SMTP_URL && MAIL_FROM);
}

async function sendEmail({ to, subject, text }) {
  if (process.env.SMTP_URL === 'print') {
    console.log(`\n--- Email to ${to} ---\n${subject}\n\n${text}\n---\n`);
    return;
  }
  // `to` as an object: nodemailer would split a plain string with a comma into two addresses.
  await nodemailer.createTransport(process.env.SMTP_URL)
    .sendMail({ from: process.env.MAIL_FROM, to: { name: '', address: to }, subject, text });
}

// Doesn't make the caller wait. A failure is logged by its message only, so a code never reaches the log.
function sendInBackground(work) {
  work().catch((error) => console.error('Could not send an email:', error.message));
}

module.exports = { emailAvailable, sendEmail, sendInBackground };
