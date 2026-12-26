import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

/** Rate limits per visitor. Behind Railway's proxy `req.ip` is the proxy's own address, so
 *  strangers would share a limit; the visitor's address arrives in X-Real-IP. */
@Injectable()
export class ClientIpThrottlerGuard extends ThrottlerGuard {
  protected getTracker(req: Record<string, any>): Promise<string> {
    return Promise.resolve(String(req.headers['x-real-ip'] || req.ip));
  }
}
