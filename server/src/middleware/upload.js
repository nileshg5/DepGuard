import multer from 'multer';

const MAX_FILE_BYTES = 5 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES, files: 2, fields: 0 },
});

export const uploadFiles = upload.fields([
  { name: 'packageJson', maxCount: 1 },
  { name: 'packageLock', maxCount: 1 },
]);
