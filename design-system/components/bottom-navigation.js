// Stateless navigation. The consumer owns routes, theme and visibility.
import { NAVIGATION_ICONS } from './navigation-icons.js';
const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export const APP_NAVIGATION = Object.freeze([
  { id: 'home', label: 'Главная', href: '#/' },
  { id: 'workouts', label: 'Тренировки', href: '#/workouts' },
  { id: 'progress', label: 'Прогресс', href: '#/progress' },
  { id: 'settings', label: 'Настройки', href: '#/settings' },
].map(Object.freeze));

export function bottomNavigation(activeSection, items = APP_NAVIGATION) {
  return `<ul class="bottom-navigation glass-panel">${items.map(item => {
    if (!NAVIGATION_ICONS[item.id] || !item.href.startsWith('#/')) throw new Error('Invalid navigation item');
    const current = item.id === activeSection;
    return `<li><a class="nav-item" href="${escape(item.href)}" aria-label="${escape(item.label)}"${current ? ' aria-current="page"' : ''}><svg class="icon" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">${NAVIGATION_ICONS[item.id][current ? 'active' : 'inactive']}</svg></a></li>`;
  }).join('')}</ul>`;
}
