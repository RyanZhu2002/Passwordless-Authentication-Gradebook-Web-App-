const express = require('express');
const mongoose = require('mongoose');
const nodemailer = require('nodemailer');
const bodyParser = require('body-parser');
const session = require('express-session');
const crypto = require('crypto');

const app = express();
const PORT = 8080;

// MongoDB connection
mongoose.connect('mongodb://mongodb/Gradebook', { useNewUrlParser: true, useUnifiedTopology: true });

// User Schema
const userSchema = new mongoose.Schema({
    uid: Number,
    email: String,
    secret: String,
    timestamp: Date,
});
const users = mongoose.model('users', userSchema);

//courseinfo schema
const courseinfoSchema = new mongoose.Schema({
    uid: Number,
    course: String,
    assign: String,
    score: Number,
});
const Courseinfo = mongoose.model('Courseinfo', courseinfoSchema,'courseinfo');

// Middlewares
app.use(bodyParser.urlencoded({ extended: true }));  //???
app.use(express.static('static'));
app.set('view engine', 'pug'); // Set Pug as the view engine
app.set("views","views");
app.use(session({ secret: 'secret-key', resave: false, saveUninitialized: false, cookie:{maxAge: 300000} }));

// Nodemailer transporter
const transporter = nodemailer.createTransport({
    host: "testmail.cs.hku.hk",
    port: 25,
    secure: false
});

// Routes
app.get('/login', async(req, res) => {
    const message = req.query.message === 'sessionExpired' ? 'Session expired. Please login again.' : null;
    const token = req.query.token;

    if (token){
        const decoded = JSON.parse(Buffer.from(token, 'base64').toString('utf-8'));
        
        const user = await users.find({uid: decoded.uid});

        if(user.length==0){
            return res.render('login',{msg:"Unknown user - cannot identify the student."});
        }

        if (user[0].secret !== decoded.secret){
            return res.render('login',{msg:"Fail to authenticate - incorrect secret!"});
        }

        if((new Date() - user[0].timestamp) > 60000){
            return res.render('login',{msg:"Fail to authenticate - OTP expired!"});
        }

        req.session.userId = user[0].uid;   
        return res.redirect('/courseinfo/mylist');
    }

    res.render('login',{msg:message});
});

app.post('/login', async (req, res) => {
    const email = req.body.email;

    const user = await users.find({ email: email });

    if (user.length==0) {
        return res.render('login',{msg:`Unknown user - we don't have the record for ${email} in the system.`});
    }

    const secret = crypto.randomBytes(8).toString('base64');
    const token = Buffer.from(JSON.stringify({ uid: user[0].uid, secret:secret })).toString('base64');

    const newTimestamp= new Date();

    await users.findOneAndUpdate({email:email},{$set: {secret: secret, timestamp: newTimestamp} });

    const message = {
        from: "sender@connect.hku.hk",   
        to: email,
        subject: "Authentication Token",
        html: `<p>Dear Student,</p>
               <p>You can log on to the system via the following link:</p>
               <a href="http://localhost:8080/login?token=${token}">Login</a>`
    };

    await transporter.sendMail(message);
    res.render('login',{msg:"Please check your email to get the URL for accessing the course info page."});
});



// Course Info Routes
app.get('/courseinfo/mylist', async (req, res) => {
    if (!req.session.userId) {
        return res.redirect('/login?message=sessionExpired');
    }

    // Fetch course list logic here...
    Courseinfo.find({uid: req.session.userId}).sort({course: 1}).exec().then(result=>{

        const uniqueCourses = [...new Set(result.map(record => record.course))];
        res.render('mylist', {data: uniqueCourses});
        
    })
});

app.get('/courseinfo/getscore', async (req, res) => {
    if (!req.session.userId) {
        return res.redirect('/login?message=sessionExpired');
    }

    // Fetch score logic here...
    const coursecode = req.query.course;
    const coursefind = await Courseinfo.find({uid:req.session.userId,course:coursecode});
    if(coursefind.length==0){
       return res.render('notgetscore',{coursecode:coursecode});
    }
    
    Courseinfo.find({uid: req.session.userId, course: coursecode}).exec()
    .then(result =>{

        const totalScore= result.reduce((total,record) =>total+record.score,0);
        res.render('getscore',{data: result,coursecode:coursecode,total:totalScore});
    })
    
});

app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
});
