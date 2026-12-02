export default {
  serverExternalPackages: ['@electric-sql/pglite'],
  // Fotos de usuário em boa qualidade passam de 1 MB no formulário.
  experimental: { serverActions: { bodySizeLimit: '4mb' } },
};
