declare namespace Cloudflare {
  interface Env {
    RIOT_API_KEY?: string;
    CN_MATCH_URL?: string;
    CN_MATCH_TOKEN?: string;
    DB?: D1Database;
    BUCKET?: R2Bucket;
  }
}
