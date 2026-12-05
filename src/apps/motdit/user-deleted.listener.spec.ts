import { MotditUserDeletedListener } from './user-deleted.listener.js';
import type { MotditService } from './motdit.service.js';

describe('MotditUserDeletedListener', () => {
  it('should delete all game data of the deleted user', async () => {
    const motditService = {
      removeAllOfOwner: vi.fn().mockResolvedValue(undefined),
    };
    const listener = new MotditUserDeletedListener(
      motditService as unknown as MotditService,
    );

    await listener.handle({ userId: 'user-1' });

    expect(motditService.removeAllOfOwner).toHaveBeenCalledWith('user-1');
  });
});
