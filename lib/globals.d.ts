/**
 * globals.d.ts —— Node 运行时全局的最小声明（只声明本插件用到的三个名字）
 *
 * 为什么需要它：套件要求插件 tsconfig 用 `types: []`、不引入 @types/node，
 * 但插件跑在主进程里，`require` / `module` / `Buffer` 是真实存在的 CommonJS 全局。
 * 不声明这三个名字，`tsc -p tsconfig.json` 会报 30 条 TS2580 并以退出码 2 结束
 * （产物照样输出，于是「编译失败」被当成了正常现象）。
 *
 * 边界：这里**只**声明 Node 运行时全局，不声明也不补造任何 SDK 能力；
 * 这些声明不产生任何运行时代码，编译产物与声明前逐字节一致。
 */
/** 运行时 require：只用于加载 Node 内置模块，返回类型只能是 any（没有 @types/node） */
declare function require(id: string): any;
/** CommonJS 模块对象（各模块末尾都用 `module.exports = {...}` 导出） */
declare const module: { exports: any };
/** 只用到 Buffer.concat(...).toString("utf8") 这一条链路 */
declare const Buffer: {
  concat(chunks: readonly any[]): { toString(encoding?: string): string };
};
