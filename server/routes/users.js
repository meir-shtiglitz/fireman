const express = require('express');
const { connection } = require('../controlers/db');
const router = express.Router();
const jwt = require('jsonwebtoken');
const { isRoleAdmin } = require('../controlers/isRoleAdmin');
const User = require('../models/user');

router.get('/', isRoleAdmin, (req,res) => {
    User.find({}, (error, users) => {
        console.log("error || users",error||users);
        if(error || !users || !users.length) return res.status(401).send({error:error, reason: "we didn't find users"});
        return res.status(200).send(users);
    })
})

router.post('/login', (req, res) => {
    const {email, password} = req.body;
    if (typeof email !== "string" || typeof password !== "string" || !password) return res.sendStatus(400);
    User.findOne({email}, (error,user) => {
        if(error || !user || !user.checkPassword(password)) return res.status(401).send({reason: "email or password is didn't match"});
        const {_id, role} = user;
        const token = jwt.sign(_id.toJSON(), process.env.TOKEN_SECRET);
        return res.status(200).json({token, user:{email ,role}});
    });
})

router.post('/register', (req, res) => {
    const { name, email, password } = req.body;
    if (typeof email !== "string" || typeof password !== "string" || !password) return res.sendStatus(400);
    const newUser = new User({ name, email, password, role: 1 });
    newUser.save((error, result) => {
        if(error || !result) return res.status(401).send({reason: "sumthing went bad..."});
        const token = jwt.sign(result._id.toJSON(), process.env.TOKEN_SECRET);
        return res.status(200).json({token, user:{email:result.email,role:1}});
    })
})

// login by token
router.post('/login/token/:token', (req, res) => {
    // console.log("req.params",req.params);
    const {token} = req.params;
    let crackedToken;
    try { crackedToken = jwt.verify(token, process.env.TOKEN_SECRET, { algorithms: ["HS256"] }); }
    catch { return res.sendStatus(401); }
    User.findById(crackedToken, (error, user) => {
        if(error || !user) return res.status(401).send({error:error, reason: "invalid token"});
        const {email, role} = user;
        return res.status(200).json({token, user:{email ,role}});
    })
})

router.post('/role', isRoleAdmin, (req, res) => {
    // console.log("req.body",req.body);
    // const {email, password} = req.body;
    // const secret = uuidv4();
    // console.log("secret",secret);
    // const hashpass = cryptoJS.HmacSHA1(password, secret);
    // console.log("hashpass",hashpass);
    // connection.query(`INSERT INTO users (email, hashpass, secret) VALUES ("${email}","${hashpass}","${secret}")`, (err, result, fields) => {
    //     console.log("err",err); 
    //     console.log("result",result);
    //     if(err || !result) return res.status(401).send({reason: "sumthing went bad..."});
    //     return res.status(200).json(result);
    // })
})

module.exports = router;
