export interface IncomingPatchMessage {
  id: string;
  channelId: string;
  content: string;
  createdTimestamp: number;
  authorId: string;
  authorBot: boolean;
  webhookId?: string | null;
}

export interface FlushedPatchBatch {
  channelId: string;
  messageIds: string[];
  combinedLog: string;
  receivedAt: string;
}

export interface PatchBufferOptions {
  patchFeedChannelId: string;
  botUserId?: string;
  debounceMs?: number;
  onFlush: (batch: FlushedPatchBatch) => void | Promise<void>;
}

/**
 * Multi-message chronological debounce buffer for Deepwoken's split weekly patch logs.
 * CRITICAL ToS-safe rule: accepts followed Announcement Channel webhook messages
 * (where webhookId is present and author.bot === true), while ignoring the bot's own messages.
 */
export class PatchDebounceBuffer {
  private readonly patchFeedChannelId: string;
  private readonly botUserId?: string;
  private readonly debounceMs: number;
  private readonly onFlush: (batch: FlushedPatchBatch) => void | Promise<void>;
  private pending: IncomingPatchMessage[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: PatchBufferOptions) {
    this.patchFeedChannelId = options.patchFeedChannelId;
    this.botUserId = options.botUserId;
    this.debounceMs = options.debounceMs ?? 150_000;
    this.onFlush = options.onFlush;
  }

  /**
   * Returns true if the message was accepted into the debounce buffer, false if ignored.
   */
  public ingest(msg: IncomingPatchMessage): boolean {
    // Only watch the configured #patch-feed channel
    if (msg.channelId !== this.patchFeedChannelId) {
      return false;
    }

    // Ignore our own bot's messages to prevent feedback loops
    if (this.botUserId && msg.authorId === this.botUserId) {
      return false;
    }

    // Accept followed announcement webhook messages (webhookId != null, even though authorBot === true)
    // and normal admin test messages in #patch-feed; ignore unrelated non-webhook bots.
    if (msg.authorBot && !msg.webhookId) {
      return false;
    }

    const trimmed = msg.content.trim();
    if (!trimmed) {
      return false;
    }

    this.pending.push({ ...msg, content: trimmed });

    if (this.timer) {
      clearTimeout(this.timer);
    }
    this.timer = setTimeout(() => {
      void this.flushNow();
    }, this.debounceMs);

    return true;
  }

  public getPendingCount(): number {
    return this.pending.length;
  }

  public async flushNow(): Promise<FlushedPatchBatch | null> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.pending.length === 0) return null;

    const batchMessages = [...this.pending].sort((a, b) => a.createdTimestamp - b.createdTimestamp);
    this.pending = [];

    const batch: FlushedPatchBatch = {
      channelId: this.patchFeedChannelId,
      messageIds: batchMessages.map((m) => m.id),
      combinedLog: batchMessages.map((m) => m.content).join("\n"),
      receivedAt: new Date().toISOString(),
    };

    await this.onFlush(batch);
    return batch;
  }

  public clear(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.pending = [];
  }
}
