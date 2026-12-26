var mongoose = require('mongoose');
const dns = require("dns")

dns.setServers([
    '1.1.1.1',
    '8.8.8.8'
])

mongoose.connect('mongodb+srv://portfolio:portfolio1996@cluster0.yf62c.mongodb.net/?retryWrites=true&w=majority')