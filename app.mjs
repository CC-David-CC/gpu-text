export function mount(host) {
  const doc = host.document ?? document;
  const element = doc.createElement('section');
  element.className = 'window-content';
  const view = element.attachShadow({mode: 'open'});
  view.innerHTML = `
    <link rel="stylesheet" href="${new URL('./style.css', import.meta.url).href}">
    <main>
      <form>
        <label>Prompt
          <textarea rows="5" maxlength="3000" required></textarea>
        </label>
        <p data-price>Checking GPU price…</p>
        <button type="submit" disabled>Generate text</button>
        <button type="button" data-resume hidden>Check last request</button>
      </form>
      <p role="status"></p>
      <section aria-label="Generated answer" hidden><h2>Answer</h2><div data-answer></div></section>
    </main>`;
  const events = new AbortController();
  const {signal} = events;
  const find = selector => view.querySelector(selector);
  const prompt = find('textarea');
  const generate = find('button[type=submit]');
  const resume = find('[data-resume]');
  const status = find('[role=status]');
  let busy = false;
  let compute;
  let quote;
  function refresh() {
    generate.disabled = busy || !quote?.canSubmit || Boolean(compute?.pending())
      || BigInt(quote.available) < BigInt(quote.price);
    resume.disabled = busy;
    resume.hidden = !compute?.pending();
  }
  async function updateQuote() {
    try {
      quote = await compute.quote();
      find('[data-price]').textContent = compute.priceText(quote);
    } catch {
      quote = undefined;
      if (!signal.aborted) find('[data-price]').textContent = 'GPU text is unavailable.';
    }
  }
  async function run(request) {
    if (busy || signal.aborted) return;
    busy = true;
    refresh();
    try {
      status.textContent = 'Submitting…';
      const result = await request(message => { status.textContent = message; });
      find('[data-answer]').textContent = result.text;
      find('section').hidden = false;
      status.textContent = 'Text generated.';
    } catch (error) {
      if (!signal.aborted) status.textContent = error.message;
    } finally {
      busy = false;
      if (!signal.aborted) {
        await updateQuote();
        refresh();
      }
    }
  }
  find('form').addEventListener('submit', event => {
    event.preventDefault();
    if (generate.disabled || !prompt.value.trim()) return;
    void run(progress => compute.submit({prompt: prompt.value.trim()}, progress));
  }, {signal});
  resume.addEventListener('click', () => void run(progress => compute.resume(progress)), {signal});
  void host.compute('llm', signal).then(async client => {
    compute = client;
    await updateQuote();
    if (!signal.aborted) refresh();
  }).catch(() => {
    if (!signal.aborted) find('[data-price]').textContent = 'GPU text is unavailable.';
  });
  return {element, focus: () => prompt.focus(), dispose: () => events.abort()};
}
