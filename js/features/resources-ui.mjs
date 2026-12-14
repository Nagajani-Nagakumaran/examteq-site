function savePdf(document, blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = name;
  document.body.append(link);
  try { link.click(); }
  finally { link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
}

export function setupResourceLibrary(document, service, save = (blob, name) => savePdf(document, blob, name)) {
  const list = document.getElementById('resourceList');
  const status = document.getElementById('resourceStatus');
  const refresh = document.getElementById('resourceRefresh');
  let revision = 0, currentId = null;
  function clear() {
    ++revision; currentId = null; list.replaceChildren(); status.textContent = ''; refresh.disabled = true;
  }
  async function load(userId) {
    clear(); currentId = userId; const version = revision;
    status.textContent = 'Loading your learning materials…';
    try {
      const groups = await service.list(userId);
      if (version !== revision) return;
      for (const group of groups) {
        const section = document.createElement('section');
        const heading = document.createElement('h3'); heading.textContent = group.label; section.append(heading);
        if (!group.files.length) {
          const p = document.createElement('p'); p.textContent = 'No materials available yet.'; section.append(p);
        }
        for (const name of group.files) {
          const row = document.createElement('div'); row.className = 'resource-row';
          const label = document.createElement('span'); label.textContent = name;
          const button = document.createElement('button'); button.type = 'button'; button.className = 'cta-button'; button.textContent = 'Download PDF';
          button.setAttribute('aria-label', `Download ${name}`);
          button.addEventListener('click', async () => {
            if (version !== revision || button.disabled) return;
            button.disabled = true; status.textContent = 'Preparing your download…';
            try {
              const blob = await service.download(userId, group.group, name);
              if (version !== revision) return;
              save(blob, name); status.textContent = 'Download started.';
            } catch {
              if (version === revision) status.textContent = 'Unable to download this resource. Refresh your library or contact ExamTeq.';
            } finally { if (version === revision) button.disabled = false; }
          });
          row.append(label, button); section.append(row);
        }
        list.append(section);
      }
      status.textContent = groups.length ? '' : 'No learning materials have been assigned to your account yet.';
    } catch {
      if (version === revision) { list.replaceChildren(); status.textContent = 'Unable to load your learning materials. Please try again.'; }
    } finally { if (version === revision) refresh.disabled = false; }
  }
  refresh.addEventListener('click', () => { if (currentId && !refresh.disabled) return load(currentId); });
  clear();
  return { clear, load };
}
