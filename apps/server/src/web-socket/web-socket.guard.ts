import { CanActivate, ExecutionContext, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from 'nestjs-prisma';
import { WsException } from '@nestjs/websockets';
import { Socket } from 'socket.io';

import { isOriginAllowed } from '@/environments/allowed-urls';

/** Page origin of the SDK socket: the handshake Origin header, else the Referer's origin. */
const getSocketOrigin = (client: Socket): string | undefined => {
  const { origin, referer } = client.handshake?.headers ?? {};
  if (typeof origin === 'string' && origin) {
    return origin;
  }
  if (typeof referer === 'string' && referer) {
    try {
      return new URL(referer).origin;
    } catch {
      return undefined;
    }
  }
  return undefined;
};

@Injectable()
export class WebSocketAuthGuard implements CanActivate {
  private readonly logger = new Logger(WebSocketAuthGuard.name);

  constructor(private prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const client: Socket = context.switchToWs().getClient();
    const data = context.switchToWs().getData();

    // Extract token from message body
    const token = data?.token;
    if (!token) {
      throw new WsException('Missing token');
    }

    // Find environment by token
    const environment = await this.prisma.environment.findFirst({
      where: { token },
    });

    if (!environment) {
      throw new WsException('Invalid token');
    }

    // The SDK may only be served to the origins listed on the environment (if any).
    const origin = getSocketOrigin(client);
    if (!isOriginAllowed(environment.allowedUrls, origin)) {
      this.logger.warn(`Refused environment ${environment.id} for origin ${origin ?? '(none)'}`);
      throw new WsException('Origin not allowed');
    }

    // Attach environment to socket for later use
    client.data.environment = environment;

    return true;
  }
}
