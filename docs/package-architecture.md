# Arquitetura de pacotes Elínea

Este documento registra a auditoria e o estado incremental da separação entre API,
SDK, UI e storefront. Ele complementa `docs/context.md` e deve acompanhar cada fase
de extração.

## Classificação do código auditado

### Backend

- resolução e isolamento de tenant por `site_id`;
- estoque, descontos, frete, totalização, pagamento e criação de pedidos;
- emissão e rotação das credenciais de storefront;
- autenticação e autorização de clientes e administradores.

A API recalcula o frete dos Correios no checkout usando a loja, o CEP
e os itens persistidos. O Nitro encaminha pelo SDK o provedor, o código
da modalidade e o preço exibido. A confirmação usa a tarifa da API.
Se a cotação mudar, a API retorna HTTP 422 e preserva o carrinho.
Consulte o [contrato do checkout](../../elinea-api/docs/context.md#frete-no-checkout).

### `@elinea/sdk`

- cliente HTTP, headers, autenticação e sessão de carrinho;
- envelopes, paginação, DTOs públicos, mappers e erros normalizados;
- store, catálogo, produtos por slug, categorias, marcas, carrinho, frete, cupom,
  checkout, customer, wishlist, pedidos, pagamentos, analytics e newsletter.

O SDK é TypeScript puro e não contém imports de Vue ou Nuxt.

### `@elinea/ui`

- `@elinea/ui/core`: primitivas `Ui*` sem conhecimento de produto;
- `@elinea/ui/marketing`: componentes `Marketing*` do site institucional;
- `@elinea/ui/storefront`: componentes `Storefront*`, provider/adapters de comércio,
  produto, preço, quantidade, carrinho, categorias, header e footer;
- `@elinea/ui/painel`: componentes administrativos compartilhados com tema opcional.

Os componentes aceitam slots e variantes. O estilo `base` é o default; identidade de
outros clientes entra por CSS variables e composição.

Imports novos devem usar o subpath do domínio. Os aliases antigos com prefixo
`Elinea` existem apenas na entrada raiz durante a transição. A decisão completa está
documentada em `elinea-ui/docs/context.md`.

### Storefront

- leitura do `runtimeConfig` privado no Nitro;
- rotas internas que protegem credenciais e sessões do browser;
- roteamento Nuxt, SEO e conteúdo do cliente;
- branding, assets e composição visual exclusiva da loja.

## Estado transitório

Os pacotes estão em repositórios independentes em `../elinea-sdk` e `../elinea-ui`,
mas são consumidos por dependências `file:` enquanto não há publicação em registry.
Cada pacote já possui versão e build próprios.

O layer `layers/storefront-core` ainda mantém estado Nuxt de carrinho/wishlist e
adapta os contratos visuais antigos. A única composição ativa está em
`app/components` e preserva o HTML/CSS aprovado. Ela deve migrar componente
a componente para `@elinea/ui`, sempre com screenshots comparativos desktop/mobile.

O checkout cria o pedido e encaminha o cliente ao pagamento quando configurado. A área de conta foi migrada para o storefront:
perfil, endereços, pedidos e configuração de 2FA usam contratos do SDK. A extração
de suas estruturas para o UI deve acompanhar a estabilização desses fluxos.

## Próximas fases

1. Publicar `@elinea/sdk` e `@elinea/ui` e substituir dependências `file:` por ranges.
2. Configurar credenciais nos sites existentes e retirar o fallback local por slug.
3. Migrar `BaseProductCard`, grids e produto com comparação visual automatizada.
4. Migrar header, footer, categorias e overlays mantendo slots específicos da loja.
5. Extrair estruturas reutilizáveis de checkout e conta para o UI.
6. Remover contratos snake_case e o layer `storefront-core` após o último consumidor.

Não criar `@elinea/nuxt` até pelo menos dois storefronts demonstrarem repetição real
nos adapters Nuxt.
