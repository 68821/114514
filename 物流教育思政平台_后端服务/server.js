import express from 'express';
import multer from 'multer';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3001;

// 增加请求大小限制以支持大文件上传
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// 中间件 - 允许所有来源的跨域请求（开发环境）
app.use(cors({
    origin: function (origin, callback) {
        // 开发环境：允许所有来源
        if (!origin) return callback(null, true);
        
        const allowedOrigins = [
            'http://localhost:3000',
            'http://localhost:3001', 
            'http://localhost:8000',
            'http://127.0.0.1:8000',
            'http://127.0.0.1:5500',
            'http://localhost:5500',
            'http://localhost:8080',
            'http://127.0.0.1:8080',
            'http://localhost:8001',
            'http://127.0.0.1:8001',
            'https://lg.xrcdx-mhp.top',
            'http://lg.xrcdx-mhp.top'
        ];
        
        // 允许所有本地开发和生产环境
        if (allowedOrigins.indexOf(origin) !== -1 || 
            !origin || 
            origin.includes('localhost') || 
            origin.includes('127.0.0.1') ||
            origin.includes('lg.xrcdx-mhp.top')) {
            callback(null, true);
        } else {
            console.log('CORS拒绝来源:', origin);
            callback(new Error('Not allowed by CORS'));
        }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Origin'],
    exposedHeaders: ['Content-Disposition'],
    maxAge: 86400
}));
app.use(express.json());
app.use(express.static('dist'));
app.use('/Pages', express.static('Pages')); // 添加Pages目录的静态文件服务
app.use('/uploads', express.static('uploads')); // 添加uploads目录的静态文件服务
app.use('/src', express.static('src')); // 添加src目录的静态文件服务

// 设置编码中间件
app.use((req, res, next) => {
    req.setEncoding('utf8');
    next();
});

// 处理所有OPTIONS预检请求
app.use((req, res, next) => {
    if (req.method === 'OPTIONS') {
        res.header('Access-Control-Allow-Origin', req.headers.origin || '*');
        res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
        res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, Accept');
        res.header('Access-Control-Allow-Credentials', 'true');
        res.header('Access-Control-Max-Age', '86400');
        return res.status(200).end();
    }
    next();
});

// 确保上传目录存在
const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

// 文件名编码处理函数 - 针对Windows系统优化
function sanitizeFilename(filename) {
    if (!filename) return 'unnamed';
    
    // 处理Windows系统的编码问题
    let decodedFilename = filename;
    
    // 尝试不同的编码方式
    try {
        // 处理可能的ISO-8859-1编码问题
        if (Buffer.from(filename, 'latin1').toString('latin1') === filename) {
            decodedFilename = Buffer.from(filename, 'latin1').toString('utf8');
        }
    } catch (e) {
        console.warn('编码转换失败，使用原始文件名:', e.message);
        decodedFilename = filename;
    }
    
    // 清理文件名：保留中文、字母、数字、下划线、连字符和空格
    const cleanFilename = decodedFilename
        .replace(/[^\u4e00-\u9fa5\u3040-\u309f\u30a0-\u30ff\w\s-\.]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    
    // 限制文件名长度，防止Windows路径过长问题
    const maxLength = 100;
    let finalName = cleanFilename || '文件';
    if (finalName.length > maxLength) {
        finalName = finalName.substring(0, maxLength);
    }
    
    return finalName;
}

// 配置文件上传
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        // 所有文件都上传到uploads根目录
        cb(null, uploadDir);
    },
    filename: function (req, file, cb) {
        // 完全使用原始文件名，存在重名风险
        const originalName = sanitizeFilename(file.originalname);
        cb(null, originalName);
    }
});

const upload = multer({ 
    storage: storage,
    limits: {
        fileSize: 200 * 1024 * 1024 // 200MB限制
    },
    fileFilter: function (req, file, cb) {
        const allowedExts = /\.(pdf|doc|docx|xls|xlsx|ppt|pptx|txt|zip|rar|jpg|jpeg|png|gif)$/i;
        const extname = allowedExts.test(path.extname(file.originalname));
        
        if (extname) {
            return cb(null, true);
        } else {
            cb(new Error('不支持的文件类型'));
        }
    }
});

// 获取文件列表
app.get('/api/files', (req, res) => {
    const search = req.query.search;
    
    let files = [];
    
    function scanDirectory(dir) {
        try {
            const items = fs.readdirSync(dir);
            items.forEach(item => {
                const fullPath = path.join(dir, item);
                const stat = fs.statSync(fullPath);
                
                if (!stat.isDirectory()) {
                    const fileInfo = {
            id: Date.now() + Math.random(),
            name: item,
            originalName: item,
            type: path.extname(item).toLowerCase(),
            mimetype: getMimeType(item),
            size: formatFileSize(stat.size),
            uploadDate: stat.mtime.toISOString(),
            date: stat.mtime.toISOString().split('T')[0],
            category: '全部文件',
            description: '',
            uploader: 'admin',
            downloadCount: Math.floor(Math.random() * 100) + 1,
            path: item
        };
                    
                    // 搜索筛选
                    if (!search || item.toLowerCase().includes(search.toLowerCase())) {
                        files.push(fileInfo);
                    }
                }
            });
        } catch (error) {
            console.error('扫描目录错误:', error);
        }
    }
    
    scanDirectory(uploadDir);
    
    // 按日期排序
    files.sort((a, b) => new Date(b.date) - new Date(a.date));
    
    res.json({
        success: true,
        data: files,
        total: files.length
    });
});

// 文件上传接口
app.post('/api/upload', upload.array('files'), (req, res) => {
    try {
        console.log('收到上传请求:', {
            filesCount: req.files ? req.files.length : 0,
            title: req.body.title
        });

        if (!req.files || req.files.length === 0) {
            return res.status(400).json({
                success: false,
                message: '没有选择文件'
            });
        }

        const files = req.files.map(file => ({
            name: file.originalname,
            filename: file.filename,
            type: path.extname(file.originalname).toLowerCase(),
            size: formatFileSize(file.size),
            date: new Date().toISOString().split('T')[0],
            category: '全部文件',
            description: req.body.description || ''
        }));

        console.log('文件信息:', files.map(f => ({ name: f.name })));

        res.json({
            success: true,
            message: '文件上传成功',
            data: files
        });
    } catch (error) {
        console.error('上传错误:', error);
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

// 文件下载接口
app.get('/api/download/:filename', (req, res) => {
    const { filename } = req.params;
    const filePath = path.join(uploadDir, filename);
    
    if (!fs.existsSync(filePath)) {
        return res.status(404).json({
            success: false,
            message: '文件不存在'
        });
    }
    
    res.download(filePath, filename);
});

// 文件删除接口
app.delete('/api/delete/:filename', (req, res) => {
    const { filename } = req.params;
    const filePath = path.join(uploadDir, filename);
    
    if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
        res.json({
            success: true,
            message: '文件删除成功'
        });
    } else {
        res.status(404).json({
            success: false,
            message: '文件不存在'
        });
    }
});

// 辅助函数：格式化文件大小
function formatFileSize(bytes) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

// 获取MIME类型
function getMimeType(filename) {
    const ext = path.extname(filename).toLowerCase();
    const mimeTypes = {
        '.pdf': 'application/pdf',
        '.doc': 'application/msword',
        '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        '.ppt': 'application/vnd.ms-powerpoint',
        '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        '.xls': 'application/vnd.ms-excel',
        '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        '.txt': 'text/plain',
        '.zip': 'application/zip',
        '.rar': 'application/x-rar-compressed'
    };
    return mimeTypes[ext] || 'application/octet-stream';
}

// 视频上传相关配置
const videoDir = path.join(__dirname, 'uploads', 'videos');
const coverDir = path.join(__dirname, 'uploads', 'covers');

// 确保视频和封面目录存在
if (!fs.existsSync(videoDir)) fs.mkdirSync(videoDir, { recursive: true });
if (!fs.existsSync(coverDir)) fs.mkdirSync(coverDir, { recursive: true });

// 视频上传配置
const videoStorage = multer.diskStorage({
    destination: function (req, file, cb) {
        if (file.fieldname === 'video') {
            cb(null, videoDir);
        } else if (file.fieldname === 'cover') {
            cb(null, coverDir);
        }
    },
    filename: function (req, file, cb) {
        const originalName = sanitizeFilename(file.originalname);
        cb(null, originalName);
    }
});

const videoUpload = multer({ 
    storage: videoStorage,
    limits: {
        fileSize: 500 * 1024 * 1024 // 500MB限制
    },
    fileFilter: function (req, file, cb) {
        if (file.fieldname === 'video') {
            const allowedExts = /\.(mp4|avi|mov|wmv|mkv)$/i;
            const extname = allowedExts.test(path.extname(file.originalname));
            if (extname) {
                return cb(null, true);
            } else {
                cb(new Error('不支持的视频格式'));
            }
        } else if (file.fieldname === 'cover') {
            const allowedExts = /\.(jpg|jpeg|png)$/i;
            const extname = allowedExts.test(path.extname(file.originalname));
            if (extname) {
                return cb(null, true);
            } else {
                cb(new Error('不支持的图片格式'));
            }
        }
    }
});

// 视频上传接口
app.post('/api/video/upload', videoUpload.fields([
    { name: 'video', maxCount: 1 },
    { name: 'cover', maxCount: 1 }
]), (req, res) => {
    try {
        console.log('=== 收到视频上传请求 ===');
        console.log('请求头:', req.headers);
        console.log('请求体字段:', Object.keys(req.body));
        console.log('文件信息:', req.files ? JSON.stringify(req.files, null, 2) : '无文件');

        if (!req.files || !req.files.video || req.files.video.length === 0) {
            console.log('错误：没有选择视频文件');
            return res.status(400).json({
                success: false,
                message: '没有选择视频文件'
            });
        }

        const videoFile = req.files.video[0];
        const coverFile = req.files.cover ? req.files.cover[0] : null;

        console.log('视频文件信息:', {
            originalname: videoFile.originalname,
            filename: videoFile.filename,
            size: videoFile.size,
            path: videoFile.path
        });

        if (coverFile) {
            console.log('封面文件信息:', {
                originalname: coverFile.originalname,
                filename: coverFile.filename,
                size: coverFile.size,
                path: coverFile.path
            });
        }

        const videoInfo = {
            id: Date.now() + Math.random(),
            title: req.body.title || '未命名视频',
            description: req.body.description || '',
            category: req.body.category || '未分类',
            filename: videoFile.originalname,
            path: path.join('videos', videoFile.filename),
            cover: coverFile ? path.join('covers', coverFile.filename) : null,
            size: formatFileSize(videoFile.size),
            uploadDate: new Date().toISOString().split('T')[0],
            views: 0,
            likes: 0
        };

        console.log('准备保存视频信息:', videoInfo);

        // 保存视频信息到JSON文件
        const videoDataPath = path.join(__dirname, 'data', 'videos.json');
        let videos = [];
        if (fs.existsSync(videoDataPath)) {
            try {
                videos = JSON.parse(fs.readFileSync(videoDataPath, 'utf8'));
                console.log('已加载现有视频列表，数量:', videos.length);
            } catch (parseError) {
                console.warn('解析现有视频文件失败，创建新文件:', parseError.message);
                videos = [];
            }
        }
        videos.push(videoInfo);
        fs.writeFileSync(videoDataPath, JSON.stringify(videos, null, 2));
        console.log('视频信息已保存到:', videoDataPath);

        console.log('=== 视频上传成功 ===');
        res.json({
            success: true,
            message: '视频上传成功',
            data: videoInfo
        });

    } catch (error) {
        console.error('=== 视频上传错误 ===');
        console.error('错误类型:', error.constructor.name);
        console.error('错误信息:', error.message);
        console.error('错误堆栈:', error.stack);
        
        res.status(500).json({
            success: false,
            message: error.message || '服务器内部错误',
            error: error.toString()
        });
    }
});

// 获取视频列表接口
app.get('/api/videos', (req, res) => {
    try {
        const videoDataPath = path.join(__dirname, 'data', 'videos.json');
        let videos = [];
        
        if (fs.existsSync(videoDataPath)) {
            videos = JSON.parse(fs.readFileSync(videoDataPath, 'utf8'));
        }

        // 按上传日期排序
        videos.sort((a, b) => new Date(b.uploadDate) - new Date(a.uploadDate));

        res.json({
            success: true,
            data: videos,
            total: videos.length
        });

    } catch (error) {
        console.error('获取视频列表错误:', error);
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

// 全局错误处理中间件
app.use((error, req, res, next) => {
    console.error('全局错误处理:', error);
    
    if (error instanceof multer.MulterError) {
        if (error.code === 'LIMIT_FILE_SIZE') {
            return res.status(413).json({
                success: false,
                message: '文件过大，请确保文件不超过500MB'
            });
        } else if (error.code === 'LIMIT_UNEXPECTED_FILE') {
            return res.status(400).json({
                success: false,
                message: '上传的文件字段不正确'
            });
        } else {
            return res.status(400).json({
                success: false,
                message: '文件上传错误: ' + error.message
            });
        }
    }
    
    res.status(500).json({
        success: false,
        message: error.message || '服务器内部错误'
    });
});

// 启动服务器
app.listen(PORT, () => {
    console.log(`文件上传服务器运行在 http://localhost:${PORT}`);
    console.log(`上传目录: ${uploadDir}`);
    console.log(`视频上传目录: ${videoDir}`);
    console.log(`封面图上传目录: ${coverDir}`);
});