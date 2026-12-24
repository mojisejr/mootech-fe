import { callApi, callApiWithStatus, type ApiResult } from '../../utils/fetch'
import { LOCAL_API as API } from './endpoint-local' // not ./endpoint: keeps the retired BE entries out of v2's chunks (be-retirement 2b)

export const MemberWithFriendCreateApi = async (
  user_id: string, 
  dob: string, 
  name: string,
  surname: string,
  time: string,
  gender: string, 
  is_remember_time: boolean,
  picture_url: string,
) => {
  try {
    const path_params = {
      user_id: user_id,
      dob: dob,
      time: time,
      gender: gender,
      is_remember_time: is_remember_time,
      name: name,
      surname: surname,
      picture_url: picture_url,
    }

    const response = await callApi(API.member_with_friend.create, 'POST', '', path_params, {})

    if (response.error) {
      return response
    }

    return response
  } catch (error: any) {
    return { error }
  }
}


// v2 friend picker needs HTTP status to explain a refusal (quota, expired session, network).
// Keep the v1 MemberWithFriendCreateApi contract above unchanged.
export const MemberWithFriendCreateWithStatusApi = async (
  user_id: string,
  dob: string,
  name: string,
  surname: string,
  time: string,
  gender: string,
  is_remember_time: boolean,
  picture_url: string,
): Promise<ApiResult> =>
  callApiWithStatus(API.member_with_friend.create, 'POST', '', {
    user_id, dob, name, surname, time, gender, is_remember_time, picture_url,
  }, {})
