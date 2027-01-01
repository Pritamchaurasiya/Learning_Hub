// The form works without JavaScript. Never persist credentials in browser storage.
const reveal = document.getElementById('reveal');
const fields = document.querySelectorAll('input[type="password"]');

function showPasswords(visible) {
    for (const input of fields) input.type = visible ? 'text' : 'password';
    reveal.textContent = visible ? 'Hide password' : 'Show password';
    reveal.setAttribute('aria-pressed', String(visible));
}

reveal.hidden = false;
reveal.addEventListener('click', () => showPasswords(fields[0].type === 'password'));
document.addEventListener('visibilitychange', () => {
    if (document.hidden) showPasswords(false);
});
window.addEventListener('pagehide', () => {
    showPasswords(false);
    for (const field of fields) field.value = '';
    const code = document.getElementById('code');
    if (code) code.value = '';
});
document.getElementById('errors')?.focus();
