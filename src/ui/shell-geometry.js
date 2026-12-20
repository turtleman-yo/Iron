// Only layout measurement; lifecycle and viewport/keyboard rules are unchanged.
export function mountShellGeometry(shell) {
  const header = shell.querySelector('.app-header');
  const navigation = shell.querySelector('#bottom-navigation');
  const measure = () => {
    shell.style.setProperty('--shell-header-height', `${header.getBoundingClientRect().height}px`);
    shell.style.setProperty('--shell-navigation-height', `${navigation.hidden ? 0 : navigation.getBoundingClientRect().height}px`);
  };
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
  observer?.observe(header); observer?.observe(navigation);
  const mutations = new MutationObserver(measure);
  mutations.observe(navigation, { childList: true, attributes: true });
  window.addEventListener('resize', measure, { passive: true });
  measure();
  return () => { observer?.disconnect(); mutations.disconnect(); window.removeEventListener('resize', measure); };
}
