const express = require ('express');
const router = express.Router();
const bodyParser = require ('body-parser');
const jwt = require('jsonwebtoken');
const bcrypt = require ('bcryptjs');
const config = require('../config');
const User = require('./userSchema');
const nodemailer = require('nodemailer');
const multer = require("multer");
const RESET_PASSWORD_SECRET = 'secret_key';
const storage = multer.memoryStorage();
const mongoose = require('mongoose');
const db = mongoose.connection;
const authMiddleware = require("../middleware/authMiddleware");

const fileFilter = (req, file, cb) => {

    const allowedTypes = [
        // Image formats (optional)
        "image/jpeg",
        "image/png",

        // Audio formats
        "audio/mpeg",       // MP3
        "audio/wav",        // WAV
        "audio/x-wav",
        "audio/ogg",        // OGG
        "audio/mp4",        // M4A
        "audio/aac",
        "audio/flac",

        // Video formats
        "video/mp4",        // MP4
        "video/mpeg",       // MPEG
        "video/quicktime",  // MOV
        "video/x-msvideo",  // AVI
        "video/webm",       // WEBM
        "video/x-matroska"  // MKV
    ];

    if (allowedTypes.includes(file.mimetype)) {
        cb(null, true);
    } else {
        const error = new Error(
            "Only supported image, audio and video formats are allowed!"
        );

        error.status = 400;
        cb(error, false);
    }
};

const upload = multer({
    storage: storage,
    fileFilter: fileFilter,
    limits: {
        fileSize: 100 * 1024 * 1024 // 100 MB
    }
});

router.use(bodyParser.json({ limit: '10mb' })); 
router.use(bodyParser.urlencoded({ limit: '10mb', extended: true }));

router.get('/health',(req,res)=>{
    res.status(200).send('Health Check')
})


router.get('/tablesdata', async (req, res) => {
    try {
        const result = await db.collection('songs')
            .find({})
            .project({
                audioName: 1,
                audioType: 1
            })
            .limit(100)
            .toArray();

        const songs = result.map(song => ({
            _id: song._id,
            audioName: song.audioName,
            audioType: song.audioType,

            // Use deployed backend URL
            audioUrl: `https://audiobackend-jfe3.onrender.com/auth/song/${song._id}`
        }));

        res.status(200).json(songs);

    } catch (error) {
        console.error('Fetching songs error:', error);

        res.status(500).json({
            message: error.message
        });
    }
});


router.post('/addSong', upload.single('audio'), async (req, res) => {
    try {
        console.log("Body:", req.body);
        console.log("File:", req.file);

        if (!req.file) {
            return res.status(400).json({
                message: "Please upload an audio file"
            });
        }

        const songData = {
            audioName: req.file.originalname,
            audioType: req.file.mimetype,
            audioData: req.file.buffer,
            createdAt: new Date()
        };

        const result = await db.collection('songs').insertOne(songData);

        res.status(201).json({
            message: "Song uploaded successfully",
            insertedId: result.insertedId
        });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            error: error.message
        });
    }
});

router.get('/song/:id', async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({
                message: 'Invalid song ID'
            });
        }

        const song = await db.collection('songs').findOne({
            _id: new mongoose.Types.ObjectId(req.params.id)
        });

        if (!song || !song.audioData) {
            return res.status(404).json({
                message: 'Audio not found'
            });
        }

        // Convert MongoDB Binary data into Node.js Buffer
        const audioBuffer = Buffer.isBuffer(song.audioData)
            ? song.audioData
            : Buffer.from(song.audioData.buffer)
                .subarray(0, song.audioData.position);

        const range = req.headers.range;
        const fileSize = audioBuffer.length;

        res.setHeader('Content-Type', song.audioType || 'audio/mpeg');
        res.setHeader('Accept-Ranges', 'bytes');

        if (range) {
            const parts = range.replace(/bytes=/, '').split('-');

            const start = Number(parts[0]);
            const end = parts[1]
                ? Number(parts[1])
                : fileSize - 1;

            if (
                !Number.isInteger(start) ||
                !Number.isInteger(end) ||
                start < 0 ||
                end < start ||
                end >= fileSize
            ) {
                return res.status(416).end();
            }

            res.status(206);
            res.setHeader(
                'Content-Range',
                `bytes ${start}-${end}/${fileSize}`
            );
            res.setHeader('Content-Length', end - start + 1);

            return res.end(audioBuffer.subarray(start, end + 1));
        }

        res.setHeader('Content-Length', fileSize);
        return res.end(audioBuffer);

    } catch (error) {
        console.error('Audio fetching error:', error);

        res.status(500).json({
            message: error.message
        });
    }
});

router.get("/users", authMiddleware, async (req, res) => {
    try {
        const users = await User.find()
            .select("-password");

        res.json({
            success: true,
            count: users.length,
            data: users
        });

    } catch (err) {
        console.error("Error fetching users:", err);

        res.status(500).json({
            error: err.message
        });
    }
});

router.put("/blockUser/:id", authMiddleware, async (req, res) => {
    try {
        const id = req.params.id;

        const existingUser = await User.findById(id);

        if (!existingUser) {
            return res.status(404).json({
                success: false,
                message: "No user found with that ID"
            });
        }

        const updatedUser = await User.findByIdAndUpdate(
            id,
            {
                $set: {
                    is_blocked: true,
                    status: "blocked"
                }
            },
            { new: true }
        );

        return res.status(200).json({
            success: true,
            message: "User blocked successfully. User will be logged out automatically.",
            data: updatedUser
        });

    } catch (err) {
        console.error("Error blocking user:", err);

        return res.status(500).json({
            success: false,
            error: err.message
        });
    }
});

router.put("/unblockUser/:id", authMiddleware, async(req, res) => {
    try {
        const id = req.params.id;
        const existingUser = await User.findById(id);

        if (!existingUser) {
            return res.status(404).json({ message: "No user found with that ID" });
        }

        const updatedUser = await User.findByIdAndUpdate(
            id, { $set: { is_blocked: false, status: "unblock" } }, { new: true }
        );

        res.json({ success: true, data: updatedUser });
    } catch (err) {
        console.error("Error activating user:", err);
        res.status(500).json({ error: err.message });
    }
});
//register User

router.post("/signup", async (req, res) => {

  try {

    const { email, password, phone, name, city } = req.body;

    // Validate required fields
    if (!email || !password || !phone || !name || !city) {
      return res.status(400).json({
        message: "All fields are required."
      });
    }

    // Check existing user
    const existingUser = await User.findOne({ email });

    if (existingUser) {
      return res.status(400).json({
        message: "User already registered with this email."
      });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Create user
    const newUser = new User({
      email,
      password: hashedPassword,
      name,
      phone,
      city,
      is_blocked: false,
      created_at: new Date(),
      updated_at: new Date()
    });

    await newUser.save();

    return res.status(201).json({
      message: "Signup successful!"
    });

  } catch (err) {

    console.error("Signup Error:", err);

    return res.status(500).json({
      message: "Signup failed. Please try again."
    });

  }

});

//login user
router.post("/login", async (req, res) => {
  try {
    const user = await User.findOne({ email: req.body.email });

    if (!user) {
      return res.status(404).send({
        auth: false,
        message: "No User Found! Sing up First",
      });
    }

    if (user.is_blocked === "true") {
      return res.status(400).send({
        auth: false,
        message: "You have blocked by admin, Please Contact Us, Phone : 8917310896 ",
      });
    }

    const passIsValid = bcrypt.compareSync(req.body.password, user.password);

    if (!passIsValid) {
      return res.status(401).send({
        auth: false,
        message: "Invalid password",
      });
    }

   const token = jwt.sign(
  {
    id: user._id,
    email: user.email,
    role: user.role
  },
  process.env.JWT_SECRET,
  {
    expiresIn: '40s'
  }
);

    return res.status(200).send({
      auth: true,
      token,
      user: {
        role: user.role,
        email: user.email,
        id: user._id,
      },
    });
  } catch (err) {
    console.error("Login error:", err.message);
    return res.status(500).send({
      auth: false,
      message: "Error While Login",
    });
  }
});

router.post("/logout", (req, res) => {

    const token = req.headers["x-access-token"] || req.body.token;

    if (token) {
        tokenBlacklist.push(token);

        console.log("Token blacklisted:", token);
    } else {
        console.log("No token received during logout");
    }

    res.status(200).send({
        auth: false,
        message: "Logged out successfully"
    });

});

router.get("/userInfo", authMiddleware, (req, res) => {
    res.status(200).json({
        success: true,
        user: req.user
    });
});

module.exports = router