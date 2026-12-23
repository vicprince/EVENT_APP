import mongoose, { Document, Model, Schema } from "mongoose";


const passportLocalMongoose = require('passport-local-mongoose');

interface IUser extends Document{
    username: string,
    email:string,
    role: 'creator' | 'attendee',
    fullName?: string,
    occupation?: string
}

const UserSchema: Schema  = new Schema({
    email: {
        type:String,
        required:true,
        unique:true,
        trim:true
    },
    role:{
        type: String,
        enum: [
        'creator',
        'attendee'
        ],
        default: 'attendee'
    },
    // Both are optional on purpose: existing users don't have them, and anything that
    // displays them (the ticket) has to cope with a missing value.
    fullName: {
        type: String,
        trim: true,
        maxlength: 100
    },
    occupation: {
        type: String,
        trim: true,
        maxlength: 100
    }

})

//usermodel plugin
UserSchema.plugin(passportLocalMongoose.default);

//indexing
// UserSchema.index({ role: 1})

const UserModel: Model<IUser> = mongoose.model<IUser>(
    'eventUser',
    UserSchema
)

module.exports = UserModel;
