"use strict";
/**
 * utf8.ts —— 把 HTTPS 响应分片拼成 UTF-8 文本
 *
 * 原来用 Node 的 Buffer.concat(...).toString("utf8")。那样需要全局 Buffer 声明，
 * 而全局声明会跟着源码进宿主编译范围，和 @types/node 的 Buffer 打架。
 * 这里改用标准 TextDecoder：结果一样，不需要 Node 全局，也不产生额外依赖。
 */
export function decodeUtf8(chunks: readonly Uint8Array[]): string {
  let total = 0;
  for (const c of chunks) total += c.length;
  const all = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { all.set(c, off); off += c.length; }
  return new TextDecoder("utf-8").decode(all);
}
