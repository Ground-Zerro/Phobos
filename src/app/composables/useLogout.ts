export function useLogout() {
  const authStore = useAuthStore();
  const clientsStore = useClientsStore();

  const submit = useSubmit(
    '/api/session',
    { method: 'delete' },
    {
      revert: async () => {
        clientsStore.reset();
        authStore.userData = null;
        await navigateTo('/login');
      },
      noSuccessToast: true,
    }
  );

  return () => {
    clientsStore.cancelPending();
    return submit(undefined);
  };
}
