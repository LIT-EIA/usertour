import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { createClient } from 'redis';
import { ServerOptions } from 'socket.io';

export class RedisIoAdapter extends IoAdapter {
  private readonly configService: ConfigService;
  private adapterConstructor: ReturnType<typeof createAdapter>;

  constructor(app: any) {
    super(app);
    this.configService = app.get(ConfigService);
  }

  async connectToRedis(): Promise<void> {
    const url = `redis://${this.configService.get('redis.host')}:${this.configService.get('redis.port')}`;
    const pubClient = createClient({ url, password: this.configService.get('redis.password') });
    const subClient = pubClient.duplicate();

    await Promise.all([pubClient.connect(), subClient.connect()]);

    this.adapterConstructor = createAdapter(pubClient, subClient);
  }

  createIOServer(port: number, options?: ServerOptions): any {
    const serverOptions = {
      ...options,
      // transports: ['websocket'],
      cors: {
        origin: true,
        allowedHeaders: true,
        methods: true,
        credentials: true,
      },
    };

    const server = super.createIOServer(port, serverOptions);

    // Headers carry cookies and tokens: log only where the connection came from.
    const logger = new Logger('SocketIO');
    server.on('connection', (socket) => {
      logger.debug(`New connection from ${socket.handshake.headers.origin ?? 'unknown origin'}`);
    });

    server.adapter(this.adapterConstructor);
    return server;
  }
}
