const rateLimit = require('express-rate-limit')
const RedisStore = require('rate-limit-redis').default
const redisClient = require('../config/redis')
const envConfig = require('../config/env.config')

const createStore = (prefix) =>
  envConfig.NODE_ENV === 'test'
    ? undefined
    : new RedisStore({
        sendCommand: (...args) => redisClient.sendCommand(args),
        prefix,
      })

const ratingIpLimiter = rateLimit({
  store: createStore('rl:ratings:ip:'),
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: { msg: 'Too many rating requests, please try again later' },
  standardHeaders: true,
  legacyHeaders: false,
})

const ratingAccountLimiter = rateLimit({
  store: createStore('rl:ratings:user:'),
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyGenerator: (req) => String(req.user.userId),
  message: { msg: 'Too many rating submissions, please try again later' },
  standardHeaders: true,
  legacyHeaders: false,
})

module.exports = {
  ratingIpLimiter,
  ratingAccountLimiter,
}
