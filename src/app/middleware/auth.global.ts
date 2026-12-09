export default defineNuxtRouteMiddleware(async (to) => {
  if (to.path.startsWith('/api/') || to.path.startsWith('/setup')) {
    return;
  }

  const event = useRequestEvent();

  const authStore = useAuthStore();
  const prevUser = authStore.userData;
  const nextUser = await authStore.getSession(event);
  authStore.userData = nextUser;

  const identityChanged =
    prevUser !== null &&
    (nextUser === null ||
      nextUser.id !== prevUser.id ||
      nextUser.username !== prevUser.username);

  if (import.meta.client && (identityChanged || !nextUser?.username)) {
    useClientsStore().reset();
  }

  if (to.path === '/login') {
    if (authStore.userData?.username) {
      return navigateTo('/', { redirectCode: 302 });
    }
    return;
  }

  if (!authStore.userData?.username) {
    return navigateTo('/login', { redirectCode: 302 });
  }

  if (to.path.startsWith('/admin')) {
    if (!hasPermissions(authStore.userData, 'admin', 'any')) {
      return abortNavigation('Not allowed to access Admin Panel');
    }
  }
});
