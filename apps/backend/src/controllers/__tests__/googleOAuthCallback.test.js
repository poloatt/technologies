import { jest } from '@jest/globals';

const getToken = jest.fn().mockResolvedValue({ tokens: { access_token: 'at', refresh_token: 'rt' } });
const findByIdAndUpdate = jest.fn().mockResolvedValue({});
const fullSync = jest.fn().mockResolvedValue(null);
const syncEventsFromGoogle = jest.fn().mockResolvedValue({ created: 0, updated: 0 });

jest.unstable_mockModule('googleapis', () => ({
  google: { auth: { OAuth2: class { setCredentials() {} getToken(code) { return getToken(code); } } } },
}));
jest.unstable_mockModule('../../models/index.js', () => ({
  Users: { findById: jest.fn(), findByIdAndUpdate },
}));
jest.unstable_mockModule('../../services/googleTasksService.js', () => ({
  default: { fullSync, enableGoogleTasksForAllUserTasks: jest.fn() },
}));
jest.unstable_mockModule('../../services/googleCalendarService.js', () => ({
  default: { syncEventsFromGoogle },
}));
jest.unstable_mockModule('../../services/autoSyncService.js', () => ({ default: {} }));
jest.unstable_mockModule('../../middleware/auth.js', () => ({ checkAuth: (req, res, next) => next() }));
jest.unstable_mockModule('../../config/config.js', () => ({
  default: {
    google: { clientId: 'id', clientSecret: 'secret' },
    backendUrl: 'http://localhost:5000',
    frontendUrl: 'http://localhost:5173',
    jwtSecret: 'test-secret',
  },
}));

['log', 'warn', 'error'].forEach((m) => jest.spyOn(console, m).mockImplementation(() => {}));

const { handleCallback } = await import('../googleTasksController.js');
const calendarController = await import('../googleCalendarController.js');
const { default: calendarRoutes } = await import('../../routes/googleCalendarRoutes.js');
const { signOAuthState } = await import('../../utils/oauthState.js');

const VICTIM = '507f1f77bcf86cd799439011';
const call = async (state) => {
  const res = { send: jest.fn() };
  await handleCallback({ query: { code: 'c', state } }, res);
  return res.send.mock.calls[0][0];
};

beforeEach(() => {
  delete process.env.ALLOW_LEGACY_OAUTH_STATE;
  [getToken, findByIdAndUpdate, fullSync, syncEventsFromGoogle].forEach((m) => m.mockClear());
});

test('Calendar ya no expone un callback propio sin firma', () => {
  expect(calendarController.handleCallback).toBeUndefined();
  const paths = calendarRoutes.stack.filter((l) => l.route).map((l) => l.route.path);
  expect(paths).toContain('/auth-url');
  expect(paths).not.toContain('/callback');
});

test.each([VICTIM, `cal:${VICTIM}`])('rechaza state sin firmar (%s)', async (state) => {
  expect(await call(state)).toContain('inválida o expirada');
  expect(getToken).not.toHaveBeenCalled();
  expect(findByIdAndUpdate).not.toHaveBeenCalled();
});

test('conectar Calendar con state firmado sigue funcionando', async () => {
  expect(await call(signOAuthState({ userId: VICTIM, kind: 'cal' }))).toContain('google_calendar_auth');
  expect(findByIdAndUpdate).toHaveBeenCalledWith(
    VICTIM,
    expect.objectContaining({ 'googleCalendarConfig.enabled': true }),
  );
  expect(syncEventsFromGoogle).toHaveBeenCalledWith(VICTIM);
});

test('conectar Tasks hace un import completo y no adelanta lastSync', async () => {
  await call(signOAuthState({ userId: VICTIM, kind: 'tasks' }));
  expect(findByIdAndUpdate.mock.calls[0][1]).not.toHaveProperty(['googleTasksConfig.lastSync']);
  expect(fullSync).toHaveBeenCalledWith(VICTIM, { fullImport: true });
});
