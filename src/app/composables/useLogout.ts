export function useLogout() {
  const authStore = useAuthStore();

  const submit = useSubmit(
    '/api/session',
    { method: 'delete' },
    {
      revert: async () => {
        useClientsStore().reset();
        authStore.userData = null;
        await navigateTo('/login');
      },
      noSuccessToast: true,
    }
  );

  return () => {
    useClientsStore().cancelPending();
    return submit(undefined);
  };
}
