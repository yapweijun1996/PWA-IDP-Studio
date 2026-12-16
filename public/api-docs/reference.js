SwaggerUIBundle({
  dom_id: '#swagger-ui',
  url: './openapi.json',
  deepLinking: true,
  validatorUrl: null,
  supportedSubmitMethods: [],
  persistAuthorization: false,
  queryConfigEnabled: false,
  plugins: [() => ({wrapComponents: {
    authorizeBtn: () => () => null,
    authorizeOperationBtn: () => () => null,
  }})],
});
