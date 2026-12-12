// Заглушка не создаёт занятий и не записывает данные в LocalStorage.
const offlineStatus = document.querySelector("#offline-status");

async function prepareOfflineShell() {
  if (!("serviceWorker" in navigator)) {
    offlineStatus.textContent = "Офлайн-режим недоступен в этом браузере или контексте. Для установки нужен HTTPS.";
    return;
  }

  try {
    await navigator.serviceWorker.register("./service-worker.js");
    await navigator.serviceWorker.ready;
    offlineStatus.textContent = "Оболочка готова к работе офлайн.";
  } catch (error) {
    offlineStatus.textContent = "Не удалось подготовить офлайн-режим. Проверьте соединение и перезагрузите страницу.";
    console.error("Ошибка регистрации Service Worker:", error);
  }
}

prepareOfflineShell();

