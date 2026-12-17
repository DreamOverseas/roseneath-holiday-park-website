module.exports = {
  routes: ['session', 'status', 'submit'].map(action => ({
    method: 'POST', path: '/rhp-licence/' + action,
    handler: 'rhp-licence.' + action, config: { auth: false }
  }))
}
