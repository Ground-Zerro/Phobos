import { beforeAll, describe, expect, test, vi } from 'vitest';
import * as serverTypes from '../../server/utils/types';
import { isLocalHost } from '../../server/utils/ip';

let InterfaceUpdateSchema: typeof import('../../server/database/repositories/interface/types').InterfaceUpdateSchema;

beforeAll(async () => {
  for (const [name, value] of Object.entries(serverTypes)) {
    vi.stubGlobal(name, value);
  }
  vi.stubGlobal('isLocalHost', isLocalHost);
  ({ InterfaceUpdateSchema } =
    await import('../../server/database/repositories/interface/types'));
});

const FORM = {
  mtu: 1420,
  device: 'eth0',
  enabled: true,
  firewallEnabled: false,
  egressMode: 'wan',
  serverPublicIpV4: '109.172.81.3',
  serverPublicIpV6: null,
  serverPublicDomain: null,
};

describe('InterfaceUpdateSchema', () => {
  test('drops subnet fields so a stale form cannot overwrite the CIDR', () => {
    const parsed = InterfaceUpdateSchema.parse({
      ...FORM,
      ipv4Cidr: '10.8.0.0/24',
      ipv6Cidr: 'fdcc:ad94:bacf:61a4::cafe:0/112',
    });
    expect(parsed).not.toHaveProperty('ipv4Cidr');
    expect(parsed).not.toHaveProperty('ipv6Cidr');
    expect(parsed.mtu).toBe(1420);
  });

  test.each([
    ['serverPublicIpV4', '127.0.0.1'],
    ['serverPublicIpV4', '127.1.2.3'],
    ['serverPublicIpV4', '0.0.0.0'],
    ['serverPublicDomain', 'localhost'],
    ['serverPublicDomain', 'LocalHost'],
    ['serverPublicDomain', 'vpn.localhost'],
    ['serverPublicDomain', '127.0.0.1'],
  ])(
    'refuses %s %s because clients would connect to themselves',
    (field, value) => {
      const { error } = InterfaceUpdateSchema.safeParse({
        ...FORM,
        [field]: value,
      });
      expect(error?.issues.map(({ path, message }) => [path, message])).toEqual(
        [[[field], 'zod.interface.publicAddressLocal']]
      );
    }
  );

  test.each([
    ['serverPublicIpV4', '192.168.1.10'],
    ['serverPublicIpV4', '10.0.0.5'],
    ['serverPublicDomain', 'vpn.example.com'],
    ['serverPublicDomain', 'localhost-vpn.example.com'],
  ])('accepts %s %s', (field, value) => {
    expect(
      InterfaceUpdateSchema.safeParse({ ...FORM, [field]: value }).success
    ).toBe(true);
  });
});
