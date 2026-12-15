// Stateless navigation. The consumer owns routes, theme and visibility.
const paths = {
  home: '<path d="m3 10 9-7 9 7v10H15v-7H9v7H3Z"/>',
  workouts: '<path d="M6 9h12M6 15h12M3 7h3v10H3zM18 7h3v10h-3zM1 10v4m22-4v4"/>',
  progress: '<path d="M4 3v17h17M8 15l4-5 4 2 5-7"/>',
  settings: '<path d="m9 3-.8 2.5L6 6 3.5 8l1 2.5v3L3.5 16 6 18l2.2.5L9 21h6l.8-2.5L18 18l2.5-2-1-2.5v-3L20.5 8 18 6l-2.2-.5L15 3Z"/><circle cx="12" cy="12" r="3"/>',
};
const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export const APP_NAVIGATION = Object.freeze([
  { id: 'home', label: 'Главная', href: '#/' },
  { id: 'workouts', label: 'Тренировки', href: '#/workouts' },
  { id: 'progress', label: 'Прогресс', href: '#/progress' },
  { id: 'settings', label: 'Настройки', href: '#/settings' },
].map(Object.freeze));

export function bottomNavigation(activeSection, items = APP_NAVIGATION) {
  return `<ul class="bottom-navigation">${items.map(item => {
    if (!paths[item.id] || !item.href.startsWith('#/')) throw new Error('Invalid navigation item');
    return `<li><a class="nav-item" href="${escape(item.href)}"${item.id === activeSection ? ' aria-current="page"' : ''}><svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[item.id]}</svg><span>${escape(item.label)}</span></a></li>`;
  }).join('')}</ul>`;
}
