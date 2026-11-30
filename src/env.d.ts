/// <reference types="vite/client" />


declare module "virtual:group-research-validator" {
  const validate: (data: unknown) => boolean;
  export default validate;
}
