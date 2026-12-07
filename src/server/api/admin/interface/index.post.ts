import { attemptWarpRollback } from '../../../utils/WarpInterface';
import { InterfaceUpdateSchema } from '#db/repositories/interface/types';

export default definePermissionEventHandler(
  'admin',
  'any',
  async ({ event }) => {
    const data = await readValidatedBody(
      event,
      validateZod(InterfaceUpdateSchema, event)
    );

    if (data.firewallEnabled) {
      firewall.clearAvailabilityCache();

      const iptablesAvailable = await firewall.isAvailable();
      if (!iptablesAvailable) {
        const requiredTools = WG_ENV.DISABLE_IPV6
          ? 'iptables'
          : 'iptables and ip6tables';
        throw createError({
          statusCode: 400,
          statusMessage: `Per-Client Firewall requires ${requiredTools} to be installed on the host system. Please install ${requiredTools} before enabling this feature.`,
        });
      }
    }

    const prev = await Database.interfaces.get();
    const publicIpChanged =
      prev.serverPublicIpV4 !== data.serverPublicIpV4 ||
      prev.serverPublicIpV6 !== data.serverPublicIpV6;

    if (data.egressMode === 'warp' && !(await Database.warp.isRegistered())) {
      throw createError({
        statusCode: 400,
        statusMessage:
          'WARP egress requires a registered WARP configuration. Register WARP first.',
      });
    }

    await Database.interfaces.update(data);
    PhobosPackage.invalidate();

    const egressChanged = data.egressMode !== prev.egressMode;
    try {
      await WireGuard.saveConfig();
      if (egressChanged) {
        await asBadRequest(() =>
          data.egressMode === 'warp'
            ? WarpInterface.enable()
            : WarpInterface.disable()
        );
      }
    } catch (error) {
      if (egressChanged) {
        await attemptWarpRollback('restore previous egress mode', () =>
          Database.interfaces.update({ egressMode: prev.egressMode })
        );
      }
      throw error;
    }

    if (publicIpChanged) {
      await Obfuscator.applyAll();
    }

    return { success: true };
  }
);
