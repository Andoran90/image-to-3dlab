// Tabs for the local extensions (extensions/<name>/), added after the studio's own. See extensions/README.md.
const nav = document.querySelector('.bar-nav');
try {
  const answer = await fetch('/api/ext');
  const { extensions = [] } = answer.ok ? await answer.json() : {};
  for (const { id, label, url, error } of extensions) {
    if (error) { console.error(`extension ${id}: ${error}`); continue; }
    const tab = document.createElement('a');
    tab.className = 'nav-tab';
    tab.style.textDecoration = 'none';
    tab.href = url;
    tab.textContent = label;
    nav?.append(tab);
  }
} catch (error) {
  console.error('extensions:', error);   // the studio itself works without them
}
