/** 让 TypeScript 接受 CSS 导入。 */

declare module "*.css" {
  const text: string;
  export default text;
}
