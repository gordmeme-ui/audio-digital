const { v4: uuidv4 } = require('uuid');

class Release {
  constructor(data = {}) {
    this.id = data.id || uuidv4();
    this.title = data.title || '';
    this.artistId = data.artistId || '';
    this.artistName = data.artistName || '';
    this.genre = data.genre || '';
    this.type = data.type || 'Single'; // Single, EP, Album
    this.releaseDate = data.releaseDate || new Date();
    this.description = data.description || '';
    this.status = data.status || 'Draft'; // Draft, Pending, In Review, Approved, Rejected, Delivered
    this.label = data.label || '';
    this.catalogNumber = data.catalogNumber || '';
    this.fileUrl = data.fileUrl || '';
    this.coverUrl = data.coverUrl || '';
    this.views = data.views || 0;
    this.likes = data.likes || 0;
    this.createdAt = data.createdAt || new Date();
    this.updatedAt = new Date();
  }

  toJSON() {
    const { ...rest } = this;
    return { 
      id: this.id, 
      title: this.title, 
      artistId: this.artistId, 
      artistName: this.artistName, 
      genre: this.genre, 
      type: this.type, 
      releaseDate: this.releaseDate, 
      description: this.description, 
      status: this.status, 
      label: this.label, 
      catalogNumber: this.catalogNumber, 
      fileUrl: this.fileUrl, 
      coverUrl: this.coverUrl, 
      views: this.views, 
      likes: this.likes, 
      createdAt: this.createdAt, 
      updatedAt: this.updatedAt 
    };
  }
}

module.exports = Release;